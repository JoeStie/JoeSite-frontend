import { onDomReady } from './dom-ready.js';
import { getSession, onAuthChange, signInWithGitHub, signOut } from './auth.js';

onDomReady(() => {
    const trigger = document.getElementById('home_menu_trigger');
    const menu = document.getElementById('home_menu');
    if (trigger && menu) {
        trigger.addEventListener('click', () => {
            if (!menu.open) {
                menu.showModal();
                trigger.setAttribute('aria-expanded', 'true');
            }
        });
        menu.addEventListener('close', () => {
            trigger.setAttribute('aria-expanded', 'false');
            if (trigger.getClientRects().length) trigger.focus();
        });
        menu.addEventListener('click', event => {
            if (event.target !== menu) return;
            const rect = menu.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) menu.close();
        });
        const compactLayout = window.matchMedia('(max-width: 1024px), (max-height: 700px), (max-aspect-ratio: 3/2)');
        compactLayout.addEventListener('change', event => {
            if (!event.matches && menu.open) menu.close();
        });
    }

    const authBlocks = Array.from(document.querySelectorAll('[data-home-auth]'));
    if (!authBlocks.length) return;

    let currentUser = null;
    let busy = false;

    function setStatus(message) {
        authBlocks.forEach((block) => {
            const status = block.querySelector('[data-home-auth-status]');
            if (status) status.textContent = message;
        });
    }

    function setBusy(nextBusy) {
        busy = nextBusy;
        authBlocks.forEach((block) => {
            const button = block.querySelector('[data-home-auth-action]');
            if (button) button.disabled = busy;
        });
    }

    function renderAuth(user) {
        currentUser = user || null;
        authBlocks.forEach((block) => {
            const button = block.querySelector('[data-home-auth-action]');
            const avatar = block.querySelector('[data-home-auth-avatar]');
            const label = block.querySelector('[data-home-auth-label]');
            const hint = block.querySelector('[data-home-auth-hint]');
            if (!button || !label || !hint) return;

            if (currentUser) {
                const name = currentUser.name || 'GitHub 用户';
                button.dataset.signedIn = 'true';
                button.title = `当前已登录：${name}，点击注销登录`;
                button.setAttribute('aria-label', `${name}，点击注销登录`);
                label.textContent = name;
                hint.textContent = '注销';
                if (avatar) {
                    if (currentUser.image) {
                        avatar.src = currentUser.image;
                        avatar.hidden = false;
                    } else {
                        avatar.hidden = true;
                        avatar.removeAttribute('src');
                    }
                }
            } else {
                delete button.dataset.signedIn;
                button.title = '使用 GitHub 登录';
                button.setAttribute('aria-label', '通过 GitHub 登录');
                label.textContent = '通过 GitHub 登录';
                hint.textContent = '↗';
                if (avatar) {
                    avatar.hidden = true;
                    avatar.removeAttribute('src');
                }
            }
        });
    }

    async function handleAuthClick() {
        if (busy) return;
        setBusy(true);
        setStatus(currentUser ? '正在注销登录…' : '正在前往 GitHub 登录…');
        try {
            if (currentUser) {
                await signOut();
                setStatus('已注销登录');
            } else {
                await signInWithGitHub(location.href);
            }
        } catch (error) {
            setStatus(error.message || (currentUser ? '注销失败，请稍后重试' : '登录启动失败，请重试'));
        } finally {
            setBusy(false);
        }
    }

    authBlocks.forEach((block) => {
        const button = block.querySelector('[data-home-auth-action]');
        button?.addEventListener('click', handleAuthClick);
    });

    onAuthChange((user) => {
        renderAuth(user);
    });

    getSession().then(renderAuth).catch(() => {
        renderAuth(null);
    });
});
