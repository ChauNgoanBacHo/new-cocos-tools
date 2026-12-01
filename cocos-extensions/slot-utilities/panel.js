'use strict';

module.exports = Editor.Panel.define({
    template: `
        <header><h2>Prepare SpriteFrames</h2><div id="scope">Loading game source...</div></header>
        <section>
            <div class="section-heading"><label for="folder">ASSET FOLDER</label><span id="count">0 folders</span></div>
            <ui-input id="search" placeholder="Search game folders" show-clear><ui-icon slot="prefix" value="search"></ui-icon></ui-input>
            <div class="row">
                <ui-select id="folder" placeholder="Choose a folder"></ui-select>
            </div>
            <div id="selectedPath">No folder selected</div>
            <p>Includes subfolders. Image Type: SpriteFrame. Fix Alpha Transparency: off.</p>
            <button id="convert" disabled>Convert Images to SpriteFrame</button>
        </section>
        <pre id="status" role="status">Ready</pre>`,
    style: `
        :host{display:block;padding:20px;box-sizing:border-box;color:var(--color-normal-contrast,#ddd);font:13px sans-serif;overflow:auto}
        header{padding-bottom:16px;margin-bottom:18px;border-bottom:1px solid #484848}h2{font-size:18px;margin:0 0 8px}#scope{color:#9ecfda;font:12px monospace;overflow-wrap:anywhere;line-height:1.5}
        .section-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}label{font-size:11px;font-weight:700;color:#bbb}#count{font-size:11px;color:#999}
        p{color:var(--color-normal-contrast-weakest,#aaa);line-height:1.6;margin:16px 0}
        .row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}ui-select{flex:1;min-width:180px;min-height:30px}ui-input{display:flex;align-items:center;box-sizing:border-box;margin-bottom:10px;height:30px}
        ui-input ui-icon[slot="prefix"]{display:inline-flex;align-items:center;justify-content:center;flex:0 0 16px;width:16px;height:16px;margin:0 6px;line-height:1}
        #selectedPath{font:11px monospace;color:#999;overflow-wrap:anywhere;line-height:1.5;margin-top:10px;padding-left:2px}
        button{padding:10px 14px;border:0;border-radius:5px;background:#6655cf;color:white;font-weight:600;cursor:pointer}button:hover{background:#7968e0}button:disabled{opacity:.45;cursor:not-allowed}
        #convert{background:#087f8c;width:100%;min-height:36px}pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;background:#202126;color:#ddd;padding:12px;border:1px solid #393b42;border-radius:5px;font-size:12px}
    `,
    $: { folder: '#folder', search: '#search', convert: '#convert', status: '#status', scope: '#scope', count: '#count', selectedPath: '#selectedPath' },
    ready() {
        let folderUrl = '';
        let folders = [];
        let gameRoot = '';
        let validation = 0;
        const renderFolders = () => {
            const value = this.$.folder.value || '';
            const search = String(this.$.search.value || '').trim().toLowerCase();
            this.$.folder.textContent = '';
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = 'Choose a folder';
            this.$.folder.appendChild(placeholder);
            const matches = folders.filter(folder => folder.url.toLowerCase().includes(search) || folder.url === value);
            for (const folder of matches) {
                const option = document.createElement('option');
                option.value = folder.url;
                option.textContent = folder.url.slice(gameRoot.length + 1);
                option.title = folder.url;
                this.$.folder.appendChild(option);
            }
            this.$.folder.value = value;
            this.$.count.textContent = `${matches.length} / ${folders.length} folders`;
            return matches.length;
        };
        const validate = async () => {
            const token = ++validation;
            folderUrl = '';
            this.$.selectedPath.textContent = 'No folder selected';
            this.$.convert.disabled = true;
            if (!this.$.folder.value) return;
            try {
                const url = await Editor.Message.request('slot-utilities', 'validate-image-folder', this.$.folder.value);
                if (token !== validation) return;
                if (!gameRoot || !url.startsWith(gameRoot + '/')) throw new Error('Choose a folder inside the current game source.');
                folderUrl = url;
                this.$.selectedPath.textContent = url;
                this.$.status.textContent = url;
                this.$.convert.disabled = false;
            } catch (error) { if (token === validation) this.$.status.textContent = `Error: ${error.message}`; }
        };
        this.$.search.addEventListener('change', () => {
            const count = renderFolders();
            if (!folderUrl) this.$.status.textContent = count ? `${count} folder(s)` : 'No matching folders.';
        });
        this.$.folder.addEventListener('change', validate);
        this.$.convert.addEventListener('click', async () => {
            if (!folderUrl || !confirm(`Convert images recursively in ${folderUrl}? This changes image import settings, including Spine textures if present.`)) return;
            const target = folderUrl;
            this.$.convert.disabled = true;
            this.$.search.setAttribute('disabled', '');
            this.$.folder.setAttribute('disabled', '');
            this.$.status.textContent = 'Converting...';
            try {
                const result = await Editor.Message.request('slot-utilities', 'convert-images', target);
                this.$.status.textContent = JSON.stringify(result, null, 2);
            } catch (error) { this.$.status.textContent = `Error: ${error.message}`; }
            finally { this.$.search.removeAttribute('disabled'); this.$.folder.removeAttribute('disabled'); this.$.convert.disabled = !folderUrl; }
        });
        this.$.status.textContent = 'Loading folders from Asset Database...';
        Editor.Message.request('slot-utilities', 'list-image-folders').then(result => {
            gameRoot = result.root;
            folders = result.folders;
            this.$.scope.textContent = gameRoot.replace('db://', '');
            const count = renderFolders();
            if (!folderUrl) this.$.status.textContent = count ? `${count} game folder(s) ready.` : 'No folders found inside the current game source.';
        }).catch(error => { this.$.scope.textContent = 'No active game source'; this.$.status.textContent = `Error: ${error.message}`; });
    },
});
