<script lang="ts">
  import { onMount } from 'svelte';
  import { getSession, onAuthChange, signInWithGitHub, signOut } from '../assets/js/auth.js';

  type AuthUser = {
    id?: string;
    name?: string | null;
    image?: string | null;
  } | null;

  let { id }: { id: string } = $props();
  let user = $state<AuthUser>(null);
  let loaded = $state(false);
  let busy = $state(false);
  let menuOpen = $state(false);
  let container: HTMLDivElement | undefined = $state();

  const label = $derived(
    user ? `${user.name || 'GitHub 用户'}（点击管理登录）` : '使用 GitHub 登录'
  );
  const initial = $derived(
    Array.from(user?.name || 'G')[0]
  );

  onMount(() => {
    const unsubscribe = onAuthChange((nextUser: AuthUser) => {
      user = nextUser;
      loaded = true;
      if (!nextUser) menuOpen = false;
    });

    getSession().catch(() => {
      loaded = true;
    });

    const handleOutsideClick = (event: MouseEvent) => {
      if (menuOpen && container && !container.contains(event.target as Node)) {
        menuOpen = false;
      }
    };
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menuOpen) menuOpen = false;
    };

    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleKeydown);
    return () => {
      unsubscribe();
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleKeydown);
    };
  });

  async function handlePrimaryClick() {
    if (busy) return;
    if (user) {
      menuOpen = !menuOpen;
      return;
    }
    busy = true;
    try {
      await signInWithGitHub(location.href);
    } catch (error) {
      console.error(error);
    } finally {
      busy = false;
    }
  }

  async function handleSignOut() {
    if (busy) return;
    busy = true;
    try {
      await signOut();
      menuOpen = false;
    } catch (error) {
      console.error(error);
    } finally {
      busy = false;
    }
  }
</script>

<div class="auth-control" bind:this={container}>
  <button
    {id}
    type="button"
    class="top-btn auth-btn cyber-control"
    class:is-signed-in={Boolean(user)}
    title={label}
    aria-label={label}
    aria-haspopup={user ? 'menu' : undefined}
    aria-expanded={user ? String(menuOpen) : undefined}
    disabled={busy}
    onclick={handlePrimaryClick}
  >
    {#if user?.image}
      <img class="auth-btn-avatar" src={user.image} alt="" />
    {:else if user}
      <span class="auth-btn-initial" aria-hidden="true">{initial}</span>
    {:else}
      <span class="auth-btn-icon" aria-hidden="true"></span>
    {/if}
  </button>

  {#if loaded && user && menuOpen}
    <div class="auth-menu cyber-frame" role="menu" aria-label="账号菜单">
      <p class="auth-menu-user">{user.name || 'GitHub 用户'}</p>
      <button
        type="button"
        class="auth-menu-item auth-menu-signout cyber-control"
        role="menuitem"
        disabled={busy}
        onclick={handleSignOut}
      >
        退出登录
      </button>
    </div>
  {/if}
</div>
