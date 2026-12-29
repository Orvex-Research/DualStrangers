import { h, fill, act, toast, dialog, field, when, AppError, LANG_BASE } from './lib.js';
import { rpc, state, deleteAccount } from './api.js';
import { page, profileForm, notice } from './layout.js';

page({ identity: 'any', async render(main) {
  const me = state.me, ok = me.status === 'active', blocks = await rpc('list_blocks');
  const listBlocks = h('ul.plain'); const draw = () => fill(listBlocks, blocks.length ? blocks.map((b, n) => h('li.split', h('span', b.display_name, ' ', h('small', 'since ' + when(b.created_at))), h('button.ghost.small', { type: 'button', onclick: act(async () => { await rpc('unblock', { p_user: b.id }); blocks.splice(n, 1); draw(); }) }, 'Unblock'))) : h('li', 'You have not blocked anyone.')); draw();
  fill(main, h('div.narrow', h('h1', 'Your profile'),
    ok ? h('section.card', profileForm({ first: !me.onboarded, onsaved: () => { toast('Profile saved.'); if (!me.onboarded) location.reload(); } })) : h('section.card', h('h2', me.status === 'banned' ? 'This account is banned' : 'This account is suspended'), h('p', me.status_reason), me.status === 'suspended' && me.suspended_until && h('p', `It will be active again ${when(me.suspended_until)}.`), h('a.button.primary', { href: (LANG_BASE + '/support/') }, 'Contact support')),
    h('section.card', h('h2', 'Guest account'), h('p', 'This account lives in this browser. If you clear your browser data or switch devices, you start again as a new guest.'), h('p', 'Your ID, in case support asks for it:'), h('code', me.id)),
    h('section.card', h('h2', 'Blocked people'), listBlocks),
    h('section.card', h('h2', 'Delete account'), h('p', 'Removes your profile, photo, support messages and preferences for good. Reports about you or by you are kept without your account ID.'), h('button.danger', { type: 'button', onclick: confirmDelete }, 'Delete my account'))));
} });
function confirmDelete() {
  const input = h('input#del', { autocomplete: 'off' });
  dialog({ title: 'Delete your account?', body: h('div.form', h('p', 'This cannot be undone.'), field('Type DELETE to confirm', input)), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Delete account', cls: 'danger', run: async () => { if (input.value.trim().toUpperCase() !== 'DELETE') throw new AppError('TYPE', 'Type DELETE to confirm.'); await deleteAccount(); location.href = '/'; } }] });
}
