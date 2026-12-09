// Run after the typed ticket boundary. TypeScript-only constructs here are erasable.
type Ticket = {id:string; title:string};
type IncidentTicket = Ticket & {incident:string};
type Outcome<T> = {ok:true; value:T} | {ok:false; reason:string};
type SuccessValue<T> = T extends {ok:true; value:infer Value} ? Value : never;
type AllSuccessful<T> = [T] extends [never] ? false : [T] extends [{ok:true}] ? true : false;

type Equal<A,B> = (<T>()=>T extends A ? 1 : 2) extends
  (<T>()=>T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type T1 = Assert<Equal<SuccessValue<Outcome<Ticket>>,Ticket>>;
type T2 = Assert<Equal<SuccessValue<Outcome<string>|Outcome<number>>,string|number>>;
type T3 = Assert<Equal<AllSuccessful<Outcome<Ticket>>,false>>;
type T4 = Assert<Equal<AllSuccessful<{ok:true; value:string}|{ok:true; value:number}>,true>>;
type T5 = Assert<Equal<AllSuccessful<never>,false>>;

type WorkflowEvents = {
  queued: {ticket:Ticket};
  escalated: {ticket:IncidentTicket};
};
type EventHandlers<Events> = {
  [K in keyof Events as `on${Capitalize<K & string>}`]: (event:Events[K]) => string;
};
const handlers = {
  onQueued: ({ticket})=>ticket.id+' queued',
  onEscalated: ({ticket})=>ticket.id+' escalated as '+ticket.incident,
} satisfies EventHandlers<WorkflowEvents>;

function selectLane<Lane extends string>(permitted:readonly Lane[], fallback:NoInfer<Lane>):Lane {
  if (!permitted.includes(fallback)) throw new RangeError('Fallback is not permitted');
  return fallback;
}

type Consumer<T> = (value:T)=>string;
type Provider<T> = ()=>T;
const acceptsTicket:Consumer<Ticket> = ticket=>ticket.id;
const acceptsIncident:Consumer<IncidentTicket> = ticket=>ticket.incident;
const calledWithIncident:Consumer<IncidentTicket> = acceptsTicket;
const incidentFactory:Provider<IncidentTicket> = ()=>({id:'T1',title:'Restore login',incident:'INC-4'});
const ticketFactory:Provider<Ticket> = incidentFactory;

function compileNegatives():void {
  // @ts-expect-error NoInfer prevents the fallback from expanding the permitted union.
  selectLane(['access','billing'] as const,'elsewhere');
  // @ts-expect-error Escalation requires incident metadata.
  handlers.onEscalated({ticket:{id:'T1',title:'Restore login'}});
  // @ts-expect-error A handler mapping must contain both derived names.
  const incomplete = {onQueued:handlers.onQueued} satisfies EventHandlers<WorkflowEvents>;
  // @ts-expect-error Incident-only code cannot handle every base ticket.
  const unsafeConsumer:Consumer<Ticket> = acceptsIncident;
  // @ts-expect-error Provider<Ticket> does not promise incident metadata.
  const unsafeProvider:Provider<IncidentTicket> = ticketFactory;
  // @ts-expect-error A union containing failure is not entirely successful.
  const unsafeSuccess:AllSuccessful<Outcome<Ticket>> = true;
  void [incomplete,unsafeConsumer,unsafeProvider,unsafeSuccess];
}

function firstSuccessful<T>(results:readonly Outcome<T>[]):T|undefined {
  return results.find(result=>result.ok)?.value;
}

let checks=0;
function check(condition:boolean,message:string) {
  if (!condition) throw new Error(message);
  checks++;
}
const incident=incidentFactory();
check(handlers.onQueued({ticket:incident})==='T1 queued','mapped queue handler');
check(handlers.onEscalated({ticket:incident})==='T1 escalated as INC-4','mapped escalation handler');
check(selectLane(['access','billing'] as const,'billing')==='billing','known fallback');
let rejectedEmpty=false;
try { selectLane<string>([],'billing'); } catch (error) { rejectedEmpty=error instanceof RangeError; }
check(rejectedEmpty,'runtime collection may be empty despite widened type');
check(calledWithIncident(incident)==='T1','wide consumer works at narrow site');
check(ticketFactory().title==='Restore login','narrow provider works at wide site');
check(firstSuccessful<Ticket>([{ok:false,reason:'offline'},{ok:true,value:incident}])?.id==='T1','runtime narrowing');
check(firstSuccessful([{ok:false,reason:'offline'}])===undefined,'all failures return no value');
void compileNegatives;
console.log(checks+' runtime assertions; five type identities and six compiler negatives in the strict tsc step.');
