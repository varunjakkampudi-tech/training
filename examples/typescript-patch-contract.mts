// A JSON profile update: absence leaves the field alone; null clears it.
type Profile = { nickname: string | null };
type ProfilePatch = { nickname?: string | null };

function decodePatch(value: unknown): ProfilePatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Expected a JSON object');
  }
  if (!Object.hasOwn(value, 'nickname')) return {};
  // The presence check above is runtime; 'in' below also narrows the static type.
  if ('nickname' in value) {
    const nickname = value.nickname;
    if (nickname === null || (typeof nickname === 'string' && nickname.trim() !== '')) {
      return { nickname };
    }
  }
  throw new TypeError('nickname must be a nonblank string or null');
}

function applyPatch(profile: Profile, patch: ProfilePatch): Profile {
  if ('nickname' in patch) return { ...profile, nickname: patch.nickname };
  return profile;
}

// Compile-only counterexamples. This function is never called by the runtime fixture.
function checkStaticContract() {
  // @ts-expect-error Omission is allowed, but an explicitly undefined value is not.
  const omittedIncorrectly: ProfilePatch = { nickname: undefined };
  // @ts-expect-error A transport boundary must validate unknown input first.
  applyPatch({ nickname: 'Mira' }, JSON.parse('{}') as unknown);
  return omittedIncorrectly;
}
void checkStaticContract;

function assert(condition: boolean, label: string): void {
  if (!condition) throw new Error(label);
}

const original: Profile = { nickname: 'Mira' };
function applyWireBody(json: string): Profile {
  const wire: unknown = JSON.parse(json);
  return applyPatch(original, decodePatch(wire));
}

assert(applyWireBody('{}').nickname === 'Mira', 'omitted keeps the old value');
assert(applyWireBody('{"nickname":null}').nickname === null, 'explicit null clears the field');
assert(applyWireBody('{"nickname":"Sasha"}').nickname === 'Sasha', 'string replaces the field');
assert(original.nickname === 'Mira', 'does not mutate the existing record');
assert(JSON.stringify({ nickname: undefined }) === '{}', 'JSON omits undefined object properties');
assert(applyPatch(original, decodePatch(Object.create({ nickname: null }))).nickname === 'Mira',
  'inherited fields are not supplied updates');

for (const bad of ['null', '[]', '{"nickname":42}', '{"nickname":"  "}']) {
  let rejected = false;
  try {
    applyWireBody(bad);
  } catch (error) {
    rejected = error instanceof TypeError;
  }
  assert(rejected, `rejects invalid update: ${bad}`);
}
let rejectedUndefined = false;
try {
  decodePatch({ nickname: undefined });
} catch (error) {
  rejectedUndefined = error instanceof TypeError;
}
assert(rejectedUndefined, 'runtime boundary rejects an explicitly undefined own field');
console.log('PASS: omitted, cleared, replaced, malformed and in-memory patch cases');
