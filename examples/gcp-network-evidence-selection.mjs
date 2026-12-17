/** Offline teaching map. These labels are not Cloud Logging schemas or queries. */
const evidence = Object.freeze({
  firewall_decision: Object.freeze({
    source: 'VPC firewall rules logging',
    question: 'Which enabled firewall rule recorded an allow or deny connection decision?',
    firstCheck: 'Confirm logging was enabled on the relevant rule and inspect direction, tuple, rule and time.',
    limit: 'Records are emitted only for logged rules and Compute Engine VM traffic; no record does not prove no connection.'
  }),
  sampled_flow: Object.freeze({
    source: 'VPC Flow Logs',
    question: 'What collected flow records describe the source, destination, protocol and disposition over this interval?',
    firstCheck: 'Check subnet coverage, tuple direction, aggregation interval and sampling settings.',
    limit: 'Sampling and aggregation mean records are not one row per packet or request.'
  }),
  load_balancer_request: Object.freeze({
    source: 'Cloud Load Balancing request logs',
    question: 'What request status and backend timing did the load balancer observe?',
    firstCheck: 'Filter the correct load balancer resource, URL map/backend and UTC interval; compare backend and client outcomes.',
    limit: 'A request log is not a packet capture and does not alone prove application-level causality.'
  }),
  nat_translation: Object.freeze({
    source: 'Cloud NAT logs and metrics',
    question: 'Was an outbound TCP/UDP connection translated or dropped for lack of NAT ports?',
    firstCheck: 'Verify gateway logging mode, egress path, endpoint and allocation status; inspect NAT metrics too.',
    limit: 'Cloud NAT does not log every packet or all dropped inbound traffic; omissions and throttling are possible.'
  }),
  packet_behavior: Object.freeze({
    source: 'Packet Mirroring to an authorized collector',
    question: 'Do packet-level signals show retransmits, resets or protocol behavior that logs cannot expose?',
    firstCheck: 'Confirm mirrored source, direction, collector health and capture window before interpreting packets.',
    limit: 'Mirroring can expose payloads and adds VM bandwidth; treat captures as sensitive and scoped evidence.'
  }),
  configuration_path: Object.freeze({
    source: 'Network Intelligence Center Connectivity Tests and Network Analyzer',
    question: 'Does the configured route, firewall and topology predict a viable path?',
    firstCheck: 'Run a scoped configuration analysis and compare its assumptions with observed application and flow signals.',
    limit: 'A predicted/configured path is not proof that live data-plane packets succeeded.'
  })
});

export function selectNetworkEvidence(question) {
  if (typeof question !== 'string' || !Object.hasOwn(evidence, question))
    throw new TypeError('Choose a supported synthetic network question');
  return {question, ...evidence[question]};
}
