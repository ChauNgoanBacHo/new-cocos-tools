import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { fixNullAnchorsText, fixGameAnchors } = require('../cocos-extensions/slot-utilities/anchor-fix.js');
const fixture = (x=null,y=null) => JSON.stringify([
    {__type__:'cc.UITransform', _id:'eez8M14k5GD7ROFPMUxP4R',node:{__id__:32},_anchorPoint:{__type__:'cc.Vec2',x,y},other:null},
    {__type__:'cc.Sprite',_anchorPoint:{x:null,y:null}},
    {text:'cc.UITransform with "x": null and {} []',x:null},
],null,2);

test('patches only null UITransform anchor axes and preserves exact formatting and BOM',()=>{
    const source='\uFEFF'+fixture().replaceAll('\n','\r\n')+'\r\n';
    const result=fixNullAnchorsText(source);
    assert.equal(result.coordinates,2);assert.equal(result.components,1);
    const expected=source.replace('"x": null','"x": 0').replace('"y": null','"y": 0');
    assert.equal(result.text,expected);
    assert.equal(fixNullAnchorsText(result.text).coordinates,0);
    const partial=fixNullAnchorsText(fixture(0.5,null));
    assert.equal(partial.coordinates,1);assert.equal(JSON.parse(partial.text)[0]._anchorPoint.x,0.5);
    assert.equal(fixNullAnchorsText(fixture(0,-0.25)).text,fixture(0,-0.25));
    assert.equal(fixNullAnchorsText('[{"__type__":"cc.UITransform","_anchorPoint":null}]').coordinates,0);
    assert.equal(fixNullAnchorsText('[{"__type__":"cc.UITransform","_anchorPoint":{"x":"null","y":false}}]').coordinates,0);
    assert.equal(fixNullAnchorsText('[]').coordinates,0);
    assert.throws(()=>fixNullAnchorsText('[{"__type__":"cc.UITransform",}]'),SyntaxError);
});

function project() {
    const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'slot-anchors-')));
    const game=path.join(root,'assets','game');fs.mkdirSync(path.join(game,'prefabs'),{recursive:true});
    const scene={uuid:'scene',url:'db://assets/game/g.scene',file:path.join(game,'g.scene')};
    const prefab={uuid:'prefab',url:'db://assets/game/prefabs/a.prefab',file:path.join(game,'prefabs','a.prefab')};
    fs.writeFileSync(scene.file,fixture());fs.writeFileSync(prefab.file,fixture(0.5,null));
    const calls=[];let dirty=false,sceneId='scene',mode='scene',fail=null,mutate=null;
    async function request(channel,method,arg,content) {
        calls.push({channel,method,arg});
        if(method==='query-current-scene')return sceneId;
        if(method==='query-scene-mode')return mode;
        if(method==='query-dirty')return dirty;
        if(method==='query-asset-info')return arg==='scene'?scene:{isDirectory:true,file:game};
        if(method==='query-assets')return arg.importer==='scene'?[scene]:[prefab,{readonly:true,url:'db://assets/game/readonly.prefab'},{url:'db://assets/game-other/outside.prefab'},{url:'db://internal/x.prefab'}];
        if(method==='save-asset') {
            const asset=arg==='scene'?scene:prefab;fs.writeFileSync(asset.file,content);
            if(fail===arg){fail=null;throw Error('Importer failed after write');}
            if(mutate)mutate();
            return asset;
        }
        throw Error('Unexpected message '+method);
    }
    return {root,game,scene,prefab,calls,request,run:()=>fixGameAnchors({root:'db://assets/game',project:root,request}),setDirty:v=>dirty=v,setMode:v=>mode=v,setFail:v=>fail=v,setMutate:fn=>mutate=fn,setScene:v=>sceneId=v,close:()=>fs.rmSync(root,{recursive:true,force:true})};
}

test('scans only game scene/prefab assets, backs up originals, saves through Asset Database and reports counts',async()=>{
    const p=project();try {
        const original=fs.readFileSync(p.scene.file,'utf8');const result=await p.run();
        assert.equal(result.scanned,2);assert.equal(result.changed,2);assert.equal(result.components,2);assert.equal(result.coordinates,3);assert.equal(result.reopenScene,true);assert.deepEqual(result.errors,[]);
        const backup=JSON.parse(fs.readFileSync(result.backup,'utf8'));assert.equal(backup.files[0].content,original);assert.equal(backup.files.length,2);
        assert.equal(p.calls.filter(c=>c.method==='save-asset').length,2);assert(!p.calls.some(c=>c.method==='save-scene'));
        const again=await p.run();assert.equal(again.changed,0);assert.equal(again.backup,null);
    } finally {p.close();}
});

test('unsaved scenes, Prefab Mode, malformed JSON and escaped filesystem paths never write assets',async()=>{
    const p=project();try {
        p.setDirty(true);await assert.rejects(p.run(),/Save the current scene/);p.setDirty(false);
        p.setMode('prefab');await assert.rejects(p.run(),/Scene changed/);p.setMode('scene');
        fs.writeFileSync(p.prefab.file,'invalid');await assert.rejects(p.run(),/Invalid JSON/);
        assert.equal(p.calls.filter(c=>c.method==='save-asset').length,0);
        fs.unlinkSync(p.prefab.file);const outside=path.join(p.root,'outside.prefab');fs.writeFileSync(outside,fixture());fs.symlinkSync(outside,p.prefab.file);
        await assert.rejects(p.run(),/outside the game folder/);assert.equal(fs.readFileSync(outside,'utf8'),fixture());
    } finally {p.close();}
});

test('failed writes restore the failing asset, stop, and preserve previous successful fixes',async()=>{
    const p=project();try {
        p.setFail('prefab');const original=fs.readFileSync(p.prefab.file,'utf8');const result=await p.run();
        assert.equal(result.changed,1);assert.equal(result.errors.length,1);assert.match(result.errors[0],/Original file restored/);
        assert.equal(fixNullAnchorsText(fs.readFileSync(p.scene.file,'utf8')).coordinates,0);
        assert.equal(fs.readFileSync(p.prefab.file,'utf8'),original);
    } finally {p.close();}
});

test('stale files and scene switches stop without overwriting concurrent changes',async()=>{
    const p=project();try {
        p.setMutate(()=>fs.writeFileSync(p.prefab.file,'[]'));const result=await p.run();
        assert.equal(result.changed,1);assert.match(result.errors[0],/File changed after scanning/);assert.equal(fs.readFileSync(p.prefab.file,'utf8'),'[]');
        fs.writeFileSync(p.scene.file,fixture());fs.writeFileSync(p.prefab.file,fixture());p.setMutate(()=>p.setScene('other'));
        const switched=await p.run();assert.equal(switched.changed,1);assert.match(switched.errors[0],/Scene changed/);
    } finally {p.close();}
});

test('extension exposes the repair as a direct menu command',()=>{
    const manifest=require('../cocos-extensions/slot-utilities/package.json');
    assert(manifest.contributions.menu.some(item=>item.label==='Fix Null Anchors'&&item.message==='fix-null-anchors'));
    assert.deepEqual(manifest.contributions.messages['fix-null-anchors'].methods,['fixNullAnchors']);
});
