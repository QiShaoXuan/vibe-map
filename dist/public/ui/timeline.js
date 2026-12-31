import { t } from "./i18n.js";
export function createTimeline({ $, get, manual, map, activity, onChange, onTimelineState, applyFrame, icon, note }) {
    const slider = $('timeline'), play = $('play'), live = $('live'), commit = $('commit');
    const requests = new Set();
    let frames = [], cursor = null, shown = null;
    let version = 0, playing = false, online = false, watching = false;
    let playTimer, seekTimer, waitTimer, connected = false;
    const isLive = () => cursor === null && shown === null && !playing;
    const targetingLive = () => cursor === null && !playing;
    function status() {
        live.classList.toggle('now', targetingLive() && online && watching);
        live.setAttribute('aria-pressed', String(targetingLive()));
        live.title = !online ? t('disconnectedTitle') : !watching ? t('notWatchingTitle') : t('liveTitle');
    }
    function position() {
        const last = Math.max(0, frames.length - 1), h = cursor !== null ? frames[cursor] : undefined;
        const bar = $('gitbar');
        if (bar)
            bar.hidden = !frames.length;
        slider.max = last;
        slider.value = cursor ?? last;
        slider.disabled = play.disabled = !frames.length;
        slider.style.setProperty('--progress', (last ? 100 * slider.value / last : 100) + '%');
        commit.hidden = !h;
        if (h) {
            const stats = h.stats;
            commit.textContent = [h.date?.slice(0, 10), h.short || h.rev.slice(0, 7), (h.count ?? 1) > 1 ? t('commitsCount', { n: h.count }) : h.author, h.subject].filter(Boolean).join(' · ');
            commit.title = [commit.textContent, h.merge ? t('mergeCommit') : '', stats && t('commitStats', { a: stats.added, m: stats.modified, d: stats.deleted, r: stats.renamed })].filter(Boolean).join('\n');
        }
        slider.setAttribute('aria-valuetext', h ? commit.textContent : t('liveWorkspace'));
        $('prev').disabled = !frames.length || cursor === 0;
        $('next').disabled = cursor === null;
        status();
    }
    function setPlaying(on) {
        clearTimeout(playTimer);
        playing = on;
        icon(play, on ? 'pause' : 'play');
        play.title = t(on ? 'pauseHistory' : 'playHistory');
        onTimelineState?.({ playing: on });
    }
    function cancel() {
        version++;
        clearTimeout(waitTimer);
        clearTimeout(seekTimer);
    }
    function pause() {
        if (!playing)
            return;
        cancel();
        setPlaying(false);
        if (cursor !== shown)
            note('');
        cursor = shown;
        position();
    }
    function seek(index, delay = 0) {
        cancel();
        if (index !== null && cursor === null)
            map.clearEvents();
        cursor = index;
        position();
        note('');
        const id = version;
        if (delay)
            seekTimer = setTimeout(() => request(index, id), delay);
        else
            return request(index, id);
    }
    async function request(index, id) {
        if (requests.size >= 2)
            await Promise.race(requests);
        if (id !== version)
            return;
        const job = load(index, id);
        requests.add(job);
        try {
            await job;
        }
        finally {
            requests.delete(job);
        }
    }
    async function load(index, id) {
        waitTimer = setTimeout(() => note(t('analyzingRev'), 0), 450);
        try {
            const repo = index === null ? await get('history') : null;
            if (id !== version)
                return;
            const target = index === null ? 'live' : frames[index].rev;
            const frame = await get('snapshot?rev=' + target);
            if (id !== version)
                return;
            if (repo) {
                frames = repo.history;
                live.classList.remove('dirty');
                if (playing)
                    setPlaying(false);
            }
            shown = index;
            position();
            note('');
            applyFrame(frame, target, repo);
            if (playing)
                playTimer = setTimeout(() => seek(next()), 950);
        }
        catch (error) {
            if (id !== version)
                return;
            setPlaying(false);
            cursor = shown;
            position();
            note(error.message, 0);
        }
        finally {
            if (id === version)
                clearTimeout(waitTimer);
        }
    }
    function next() {
        return cursor === null ? 0 : cursor === frames.length - 1 ? null : cursor + 1;
    }
    function select(index, delay = 0) {
        const prevIdx = cursor ?? frames.length;
        const nextIdx = index ?? frames.length;
        const delta = nextIdx - prevIdx;
        manual();
        pause();
        if (delta !== 0)
            onTimelineState?.({ scrubDelta: delta });
        return seek(index, delay);
    }
    function stepHistory(delta) {
        const index = (cursor ?? frames.length) + delta;
        if (index < 0 || index > frames.length)
            return;
        return select(index === frames.length ? null : index);
    }
    play.onclick = () => {
        if (playing)
            return pause();
        if (!frames.length)
            return;
        manual();
        setPlaying(true);
        return seek(next());
    };
    slider.oninput = () => select(+slider.value, 90);
    slider.onclick = () => { if (cursor === null && frames.length)
        return select(frames.length - 1); };
    $('prev').onclick = () => stepHistory(-1);
    $('next').onclick = () => stepHistory(1);
    live.onclick = () => {
        const prevIdx = cursor ?? frames.length;
        if (playing)
            setPlaying(false);
        if (prevIdx !== frames.length)
            onTimelineState?.({ scrubDelta: frames.length - prevIdx });
        return seek(null);
    };
    function disconnect() { online = false; status(); }
    function goLive() {
        const wasPlaying = playing;
        if (wasPlaying)
            setPlaying(false);
        if (cursor !== null || shown !== null)
            return seek(null);
        if (wasPlaying)
            position();
    }
    function receive(msg) {
        if (msg.action === 'ready') {
            watching = !!msg.watching;
            online = true;
            status();
            if (!connected) {
                connected = true;
                return;
            }
        }
        else if (msg.action === 'watch-error') {
            watching = false;
            status();
            return;
        }
        else if (msg.action !== 'change') {
            if (isLive())
                activity(msg);
            return;
        }
        if (msg.action === 'change' && isLive()) {
            const id = map.event({ ...msg, action: t('changeAction') });
            if (id)
                onChange?.(id, msg);
        }
        if (cursor === null)
            return seek(null);
        live.classList.add('dirty');
    }
    position();
    return { pause, goLive, stepHistory, isLive, receive, disconnect, refresh: () => seek(null), refreshLabels: () => { play.title = t(playing ? 'pauseHistory' : 'playHistory'); position(); } };
}
