import { h, fill, act, toast, when } from '../lib.js';
import { admin, rpc, table, blockIp } from './core.js';
admin('IP blocks', 'users.ban', async (body, head) => {
  const list = h('section.panel'), info = h('p.callout.good'); head.lastChild.append(h('button.primary', { type: 'button', onclick: () => blockIp('', load) }, 'Block an address')); fill(body, info, list);
  async function load() {
    const d = await rpc('admin_ip_blocks'); info.classList.toggle('good', !!d.mine);
    fill(info, d.mine ? ['Your own address is ', h('code', d.mine), '. If that is right, blocking works. People can get around it with a VPN or by switching networks.'] : 'The server cannot see IP addresses, so blocking will not work.');
    fill(list, h('h2', `Blocked addresses (${d.blocks.length})`), table(['Address', 'Reason', 'Accounts seen there', 'Added', 'Ends', ''], d.blocks.map(b => h('tr', h('td', h('code', b.network)), h('td', b.reason || 'None given'), h('td', b.people), h('td', when(b.created_at)), h('td', b.expires_at ? when(b.expires_at) : 'Until removed'), h('td', h('button.small', { type: 'button', onclick: act(async () => { await rpc('admin_set_ip', { p_network: b.network, p_blocked: false }); toast('Unblocked.'); await load(); }) }, 'Unblock')))), 'No addresses are blocked. To block someone, open their name in Users or the Live Center.'));
  }
  await load();
});
