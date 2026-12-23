import { uiIcon } from "./uiIcons.js";
import { api, state, refreshAccountStatus } from './shared.js';
import { navIconSvg } from './navIcons.js';

// Passes are sold on the website, so this is the same first workspace link it has there.
export const openMultiPass = () => window.playbound.openExternal((state.accountState?.apiBase || 'https://playbound.club') + '/multi-pass');

export function mountSiteShell() {
  const sidebar = document.getElementById('sidebar');
  const nav = sidebar.querySelector('.sidebar-nav');
  const gamesGroup = nav.querySelector('.nav-group');
  const mods = document.getElementById('nav-mods');
  mods.classList.remove('sub-nav-btn'); gamesGroup.after(mods);
  const library = nav.querySelector('[data-view="library"]');
  library.closest(".nav-group").after(nav.querySelector('[data-view="deals"]'));
  const workspace = document.createElement('div'); workspace.className = 'site-workspace';
  workspace.innerHTML = '<p class="site-workspace-label">Your workspace</p><button class="nav-btn" id="site-multi-pass" title="Opens Multi Pass in your browser">' + navIconSvg('multiPass') + '<span>Multi Pass</span></button><button class="nav-btn" id="site-my-servers">' + navIconSvg('servers') + '<span>My Servers</span></button><button class="nav-btn" id="site-developer">' + navIconSvg('developer') + '<span>Developer Tools</span></button>';
  sidebar.querySelector('.sidebar-scroll').append(workspace);
  workspace.querySelector('#site-multi-pass').onclick = openMultiPass;
  workspace.querySelector('#site-my-servers').dataset.view = 'myServers';
  workspace.querySelector('#site-developer').dataset.view = 'developer';
  workspace.querySelector('#site-my-servers').after(nav.querySelector('[data-view="couch"]'));
  const preferences = document.createElement('details'); preferences.className = 'site-preferences'; preferences.innerHTML = '<summary>Discovery & Compatibility</summary>';
  preferences.append(document.getElementById('sidebar-discovery'), document.getElementById('sidebar-compat'));
  workspace.after(preferences);
  const discord = document.getElementById('sidebar-discord'); discord.lastChild.textContent = 'Join Discord ↗'; preferences.after(discord);
  const feedback = document.createElement('button'); feedback.className = 'nav-btn'; feedback.id = 'site-feedback'; feedback.type = 'button';
  feedback.innerHTML = navIconSvg('feedback') + '<span>Feedback</span>';
  feedback.onclick = () => api.navigateTo?.('settings', {section:'help', force:true});
  discord.after(feedback);
  const account = document.createElement('button'); account.id = 'site-account'; account.className = 'site-account'; account.type = 'button';
  account.innerHTML = '<span id="site-account-avatar" class="site-avatar">PB</span><span class="site-account-copy"><span id="site-account-name">Sign in to PlayBound</span><small id="site-account-description">Your account</small></span>';
  const footer = sidebar.querySelector('.sidebar-footer');
  const menu = document.createElement('details'); menu.className = 'site-account-menu';
  menu.innerHTML = '<summary aria-label="Account menu">'+uiIcon("ellipsis", "", 20)+'</summary><div></div>';
  const settings = footer.querySelector('[data-view="settings"]');
  menu.querySelector('div').append(settings, footer.querySelector('.sidebar-status'));
  const signOut = document.createElement('button'); signOut.className = 'nav-btn'; signOut.textContent = 'Sign Out'; signOut.id = 'site-signout';
  signOut.addEventListener('click', async () => { signOut.disabled = true; try { await window.playbound.clearLauncherToken(); await refreshAccountStatus(); menu.open = false; api.paintHomeGrids?.(); } finally { signOut.disabled = false; } });
  menu.querySelector('div').append(signOut);
  footer.append(account, menu);
  account.addEventListener('click', () => state.accountState?.connected ? api.navigateTo?.('settings',{section:'gaming',force:true}) : window.playbound.signIn());
  sidebar.querySelector('.site-wordmark').addEventListener('click', () => api.navigateTo?.('home'));
}
