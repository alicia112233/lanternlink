/**
 * Stand-ins for @devvit/web/client used by the local preview harness.
 * Pick a player with ?u=name in the URL (stored in a cookie for API calls).
 */
const params = new URLSearchParams(location.search);
const u = params.get('u');
if (u !== null) document.cookie = `mockuser=${encodeURIComponent(u)}; path=/`;
const day = params.get('day');
if (day !== null) document.cookie = `mockday=${encodeURIComponent(day)}; path=/`;

const cookie = (name: string) =>
    document.cookie
        .split('; ')
        .find((c) => c.startsWith(`${name}=`))
        ?.split('=')[1];

const user = cookie('mockuser');
const d = cookie('mockday');

export const context = {
    username: user ? decodeURIComponent(user) : undefined,
    postData: d ? { day: Number(d) } : undefined,
};

export const requestExpandedMode = (_e: unknown, entry: string) => {
    location.href = `${entry}.html${location.search}`;
};

export const showToast = (text: string) => {
    const el = document.createElement('div');
    el.textContent = text;
    el.className = 'll-toast ll-card px-4 py-2 text-sm';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2500);
};

export const showLoginPrompt = () => showToast('(local preview) login prompt');
export const navigateTo = (url: string) => console.log('navigateTo', url);