import { onDomReady } from './dom-ready.js';
import { getSession, onAuthChange, signInWithGitHub, signOut } from './auth.js';

/**
 * 友链列表：给滚动容器加上下渐隐遮罩，提示还有更多条目。
 *
 * 条目在构建时输出，申请入口复用全局 GitHub 登录状态。
 */
onDomReady(() => {
    const applyLink = document.getElementById('apply_friend_link');
    const logoutBtn = document.getElementById('friend_logout_btn');
    const status = document.getElementById('friend_login_status');

    function renderAuthStatus(user) {
        if (logoutBtn) {
            logoutBtn.hidden = !user;
            logoutBtn.disabled = false;
        }
        if (!status) return;
        status.textContent = user
            ? `已使用 GitHub 登录 · ${user.name || 'GitHub 用户'}`
            : '申请友情链接需使用 GitHub 登录';
    }

    onAuthChange(renderAuthStatus);
    getSession().then(renderAuthStatus).catch(() => {});

    logoutBtn?.addEventListener('click', async () => {
        if (logoutBtn.disabled) return;
        logoutBtn.disabled = true;
        if (status) status.textContent = '正在注销登录…';
        try {
            await signOut();
            if (status) status.textContent = '已注销登录';
        } catch (error) {
            if (status) status.textContent = error.message || '注销失败，请稍后重试';
            logoutBtn.disabled = false;
        }
    });

    applyLink?.addEventListener('click', async (event) => {
        event.preventDefault();
        if (applyLink.getAttribute('aria-busy') === 'true') return;
        applyLink.setAttribute('aria-busy', 'true');
        if (status) status.textContent = '正在检查 GitHub 登录状态…';
        try {
            const user = await getSession({ force: true });
            if (user) {
                location.assign(applyLink.href);
                return;
            }
            if (status) status.textContent = '正在前往 GitHub 登录…';
            await signInWithGitHub(applyLink.href);
        } catch (error) {
            if (status) status.textContent = error.message || '暂时无法检查登录状态，请稍后重试';
        } finally {
            applyLink.removeAttribute('aria-busy');
        }
    });

    const container = document.getElementById('friend_link_container');
    const wrapper = document.getElementById('friend_link_container_wrapper');
    if (!container || !wrapper) return;

    function updateScrollMask() {
        const scrollTop = container.scrollTop;
        const scrollHeight = container.scrollHeight;
        const clientHeight = container.clientHeight;

        const isTop = scrollTop <= 0;
        const isBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight;

        let mask = 'linear-gradient(to bottom, ';
        mask += isTop ? '#000 0%, #000 ' : 'transparent 0%, transparent 15px, #000 60px, #000 ';
        mask += isBottom
            ? '100%, #000 100%)'
            : 'calc(100% - 60px), transparent calc(100% - 15px), transparent 100%)';

        wrapper.style.webkitMaskImage = mask;
        wrapper.style.maskImage = mask;
    }

    const mobile = window.matchMedia('(max-width: 768px)').matches;
    document.documentElement.classList.add(mobile ? 'mobile-device' : 'desktop-device');

    container.addEventListener('scroll', updateScrollMask, { passive: true });
    window.addEventListener('resize', updateScrollMask, { passive: true });
    if (window.ResizeObserver) {
        new ResizeObserver(updateScrollMask).observe(container);
    }
    updateScrollMask();
});
