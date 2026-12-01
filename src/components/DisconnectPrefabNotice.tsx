export default function DisconnectPrefabNotice() {
    return (
        <div role="note" className="flex items-start gap-3 rounded-lg border border-red-300 border-l-[6px] border-l-red-600 bg-red-50 px-5 py-5 text-left text-red-950 dark:border-red-500/50 dark:border-l-red-400 dark:bg-red-950/60 dark:text-red-100">
            <svg aria-hidden="true" className="mt-0.5 h-7 w-7 shrink-0 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.3 4.9L2.8 18a2 2 0 001.7 3h15a2 2 0 001.7-3L13.7 4.9a2 2 0 00-3.4 0z" />
            </svg>
            <div className="min-w-0 space-y-1">
                <div className="text-xs font-extrabold uppercase text-red-700 dark:text-red-300">Bắt buộc trước khi replace</div>
                <div className="break-words text-xl font-extrabold leading-snug">Disconnect tất cả async prefab trong scene</div>
            </div>
        </div>
    );
}
