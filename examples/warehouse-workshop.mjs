// Synthetic server-rendered results for the native HTML/CSS starter.
const warehouses = [
  {name:'Alpha',region:'north'},
  {name:'Alpine',region:'south'},
  {name:'Atlas',region:'north'},
  {name:'Boreal',region:'south'},
  {name:'Cedar',region:'north'},
];
const regions = new Set(['all','north','south']);
const escaped = text => text.replace(/[&<>"']/gu,ch =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);

function page(title,body) {
  return '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>'+title+'</title><main><h1>'+title+'</h1>'+body+
    '<p><a href="/workshop">Back to search</a></p></main></html>';
}

export function workshopResults(params) {
  const query = params.get('q')?.trim() ?? '';
  const region = params.get('region') ?? 'all';
  if (params.getAll('q').length !== 1 || params.getAll('region').length > 1 ||
      !query || query.length > 40 || !regions.has(region)) {
    return {status:400,body:page('Check your filters','<p>Choose a valid region and enter 1 to 40 characters.</p>')};
  }
  const normalized = query.toLowerCase();
  const matches = warehouses.filter(row=>row.name.toLowerCase().startsWith(normalized) &&
    (region === 'all' || row.region === region));
  const list = matches.length ? '<ul>'+matches.map(row=>'<li>'+row.name+'</li>').join('')+'</ul>' :
    '<p>No warehouses matched.</p>';
  return {status:200,body:page('Warehouse results','<p>Search: '+escaped(query)+
    ' · Region: '+region+' · '+matches.length+' matches</p>'+list)};
}
