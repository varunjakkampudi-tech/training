// Standalone TypeScript 5.9 exercise: a typed ticket boundary, with real runtime checks.
type Lane = 'access' | 'billing';
type Ticket = Readonly<{id:string; lane:Lane; title:string}>;
type Incoming =
  | {kind:'valid'; ticket:Ticket}
  | {kind:'invalid'; reason:'shape'|'id'|'lane'|'title'};

function decode(input:unknown):Incoming {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {kind:'invalid',reason:'shape'};
  }
  if (!('id' in input) || !Object.hasOwn(input,'id') || typeof input.id !== 'string' || !input.id.trim()) {
    return {kind:'invalid',reason:'id'};
  }
  if (!('lane' in input) || !Object.hasOwn(input,'lane') || (input.lane !== 'access' && input.lane !== 'billing')) {
    return {kind:'invalid',reason:'lane'};
  }
  if (!('title' in input) || !Object.hasOwn(input,'title') || typeof input.title !== 'string' || !input.title.trim()) {
    return {kind:'invalid',reason:'title'};
  }
  return {kind:'valid',ticket:{id:input.id,lane:input.lane,title:input.title}};
}

function describe(result:Incoming):string {
  switch (result.kind) {
    case 'valid': return result.ticket.id + ': ' + result.ticket.title;
    case 'invalid': return 'Rejected: ' + result.reason;
    default: {
      const exhaustive:never = result;
      throw new Error(String(exhaustive));
    }
  }
}

function indexBy<T extends {id:string}>(items:readonly T[]):Map<string,T> {
  const index = new Map<string,T>();
  for (const row of items) {
    if (index.has(row.id)) throw new Error('Repeated ID '+row.id);
    index.set(row.id,row);
  }
  return index;
}

type Patch<T, Fields extends keyof T> = { [K in Fields]?: T[K] };
type TicketEdit = Patch<Ticket,'title'|'lane'>;
const lanes = {access:'Account access',billing:'Billing support'} satisfies Record<Lane,string>;

let runtimeChecks = 0;
function check(condition:boolean, message:string):void {
  if (!condition) throw new Error(message);
  runtimeChecks++;
}

// These examples are compiled but never called; error comments are assertions, not workarounds.
function rejectedAtCompileTime(ticket:Ticket):void {
  // @ts-expect-error Unknown network input needs an explicit validating boundary.
  const bad:Ticket = JSON.parse('{}') as unknown;
  // @ts-expect-error Lane only admits two stated literals.
  const unknownLane:Lane = 'internal';
  // @ts-expect-error Readonly prevents this assignment at compile time.
  ticket.id = 'rewritten';
  // @ts-expect-error An optional title may be omitted but cannot be explicitly undefined.
  const badPatch:TicketEdit = {title:undefined};
  // @ts-expect-error Generic rows still need a string key.
  indexBy([{id:12,title:'Malformed input'}]);
  // @ts-expect-error Missing billing must fail an exhaustive config contract.
  const missing = {access:'Account access'} satisfies Record<Lane,string>;
  // @ts-expect-error Map.get can return undefined under strict null checks.
  const missingTitle = indexBy([ticket]).get('does-not-exist').title;
  void [bad,unknownLane,badPatch,missing,missingTitle];
}

const input:unknown = JSON.parse('{"id":"T1","lane":"access","title":"Reset password","serverOnly":12}');
const record = decode(input);
if (record.kind !== 'valid') throw new Error('Expected a known ticket');
check(describe(record) === 'T1: Reset password','known description');
check(!('serverOnly' in record.ticket),'boundary retains only intended data');
check(describe(decode({id:'T1',lane:'new-lane',title:'Future'})) === 'Rejected: lane','unknown literal');
check(describe(decode(null)) === 'Rejected: shape','null is not a record');
check(decode(Object.create({id:'T1',lane:'access',title:'Prototype only'})).kind === 'invalid','fields must be own');
check(decode({id:'',lane:'billing',title:'Report'}).kind === 'invalid','empty ID');
check(decode({id:'T1',lane:'billing',title:'  '}).kind === 'invalid','blank title');
const index = indexBy([{...record.ticket,attempts:2}]);
check(index.get('T1')?.attempts === 2,'generic lookup retains known extra type');
check(index.get('absent') === undefined,'missing lookup is explicit');
let duplicate = false;
try { indexBy([{id:'T1'},{id:'T1'}]); } catch { duplicate = true; }
check(duplicate,'duplicates do not silently overwrite');
const edit:TicketEdit = {};
check(Object.keys(edit).length === 0 && lanes.billing === 'Billing support','optional edit and complete labels');
void rejectedAtCompileTime;
console.log(runtimeChecks + ' runtime assertions passed; see tsc run for 7 compile-negative cases.');
