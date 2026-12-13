import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';

test('subtopic evidence is visible and keyboard-operable without JavaScript', async (t) => {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {}),
    chromiumSandbox:true,
  });
  try {
    const context = await browser.newContext({javaScriptEnabled:false,reducedMotion:"reduce",viewport:{width:320,height:720}});
    await context.route(/^https?:/u, route => route.abort());
    const page = await context.newPage();
    await page.goto(new URL('../syllabus-audit.html',import.meta.url).href);
    assert.equal(await page.locator('main > ol > li').count(),31);
    assert.equal(await page.locator('details').count(),31);
    assert.equal(await page.locator('[data-course="nextjs"]').count(),0);
    const backend = page.locator('[data-course="backend-system-design"]');
    await backend.locator('summary').focus();
    await page.keyboard.press('Enter');
    const retention = backend.getByText('Network broker reconnect and durable retention', {exact:true}).locator('..');
    assert.equal(await retention.getAttribute('data-state'), 'verified-local');
    const exercise = retention.getByRole('link', {name:'Local exercise'});
    await exercise.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/backend-system-design\.html#network-broker-retention$/u);
    assert.equal(await page.locator('#network-broker-retention').count(), 1);
    assert.equal(await page.getByRole('link', {name:'executable exercise'}).getAttribute('href'),
      './examples/nats-durable-retention.py');
    await page.goBack();
    const checkpoints = JSON.parse(await readFile(new URL('../syllabus-checkpoints.json', import.meta.url), 'utf8'));
    const sourceRows = Object.values(checkpoints).flat();
    for (const state of ['verified-local', 'verified-hosted', 'environment-gated']) {
      const expected = sourceRows.filter(([, , status]) => status === state).length;
      assert.equal(await page.locator(`[data-state="${state}"]`).count(), expected, state);
    }
    assert.equal(await page.locator('[data-state="verified-hosted"]').count(), 1);
    assert.equal(await page.locator('[data-state="environment-gated"]').count(), 5);
    for (const [course, title, path, anchor, status = 'verified-local'] of [
      ['nodejs', 'Diagnose retained Buffer backing stores in a Node.js cache',
        'nodejs.html', 'buffer-cache-ownership'],
      ['nodejs', 'Recover request correlation at a detached callback boundary',
        'nodejs.html', 'async-request-context'],
      ['frontend-system-design', 'Measure an image-induced layout shift and verify space reservation',
        'frontend-system-design.html', 'layout-shift-reservation-lab'],
      ['frontend-system-design', 'Decode split UTF-8 and frame newline-delimited streaming records',
        'frontend-system-design.html', 'stream-record-boundaries'],
      ['linux', 'Diagnose disk use from a deleted but still open log',
        'linux.html', 'deleted-open-log'],
      ['typescript', 'Keep, clear, or replace fields in a JSON update',
        'typescript.html', 'patch-presence-contract'],
      ['typescript', 'Close async file handles before deleting temporary exports',
        'typescript.html', 'async-disposal-export'],
      ['backend-system-design', 'Separate fixed-window quota from worker availability',
        'backend-system-design.html', 'fixed-window-quota-lab'],
      ['react', 'Hydrate a React external store before reconciling live state',
        'react.html', 'external-store-hydration'],
      ['react', 'Preserve distinct label targets across hydrated React roots',
        'react.html', 'independent-root-hydration'],
      ['docker', 'Distinguish startup readiness from bounded application recovery',
        'docker.html', 'compose-readiness-boundary'],
      ['mongodb', 'Verify a partial-index query contract without dropping history',
        'mongodb.html', 'partial-index-query-contract'],
      ['backend-system-design', 'Measure timely responses through sustained admission pressure',
        'backend-system-design.html', 'sustained-admission-recovery'],
      ['docker', 'Verify physical PostgreSQL backup and reject a damaged copy',
        'docker.html', 'postgres-physical-backup'],
      ['fastapi', 'Verify a reversible mixed-version schema migration',
        'fastapi.html', 'mixed-schema-rollout'],
      ['web-platform-foundations', 'Choose a safe native default in a two-action form',
        'web-platform-foundations.html', 'native-form-intent'],
      ['postgresql-booking', 'Prevent overlapping confirmed bookings with an exclusion constraint',
        'postgresql-booking.html', 'range-exclusion'],
      ['materialui', 'Keep settings controls visible and keyboard-operable in forced colors',
        'materialui.html', 'settings-forced-colors-lab'],
      ['redis', 'Rediscover a writable Redis node after automatic Sentinel failover',
        'redis.html', 'redis-sentinel-rediscovery'],
      ['redis', 'Recover pending Redis Stream work without repeating a committed effect',
        'redis.html', 'stream-pending-recovery'],
      ['react', 'Restore scoped React drafts after a browser restart',
        'react.html', 'draft-profile-restart-lab'],
      ['python-backend-foundations', 'Replay a committed SQLite incident batch without double counting',
        'python-backend-foundations.html', 'durable-incident-ledger'],
      ['typescript', 'Verify an unchanged CommonJS consumer across package releases',
        'typescript.html', 'commonjs-release-policy'],
      ['frontend-system-design', 'Separate trusted click processing from completion of deferred work',
        'frontend-system-design.html', 'event-timing-click-lab'],
      ['restapi', 'Reconcile bounded webhook delivery with a durable acceptance receipt',
        'restapi.html', 'webhook-receipt-lab'],
      ['seo', 'Expose standalone pagination URLs with matching canonical signals',
        'seo.html', 'pagination-canonical-lab'],
      ['gcp-observability', 'Distinguish missing telemetry, zero traffic and a failed probe',
        'gcp-observability.html', 'alert-signal-gaps'],
      ['gcp-observability', 'Explain why stored logs and log-based counters disagree',
        'gcp-observability.html', 'log-metric-scope-lab'],
      ['python-backend-foundations', 'Reuse and retire HTTP/1.1 sockets according to response lifecycle',
        'python-backend-foundations.html', 'http-connection-lifecycle'],
      ['ai-engineering', 'Select an abstention threshold before measuring held-out results',
        'ai-engineering.html', 'abstention-threshold-lab'],
      ['ai-engineering', 'Compare recall and reciprocal rank on a fixed retrieval benchmark',
        'ai-engineering.html', 'retrieval-ranking-lab'],
      ['postgresql-booking', 'Find free slots despite NULL values in a booking import',
        'postgresql-booking.html', 'null-anti-join'],
      ['postgresql-booking', 'Prevent reporting joins from multiplying independent facts',
        'postgresql-booking.html', 'reporting-grain'],
      ['postgresql-booking', 'Prevent write skew by retrying the entire serializable transaction',
        'postgresql-booking.html', 'serializable-write-skew'],
      ['aws', 'Distinguish service startup from a misdirected health probe',
        'aws.html', 'alb-target-startup'],
      ['cicd-infrastructure', 'Reject a saved Terraform plan after intervening state changes',
        'cicd-infrastructure.html', 'terraform-stale-plan'],
      ['cicd-infrastructure', 'Keep a stale release job from overwriting a newer generation',
        'cicd-infrastructure.html', 'stale-release-generation'],
      ['linux', 'Confirm native systemd user-service restart and rollback',
        'linux.html', 'systemd-user-lifecycle', 'verified-hosted'],
    ]) {
      const details = page.locator(`[data-course="${course}"] details`);
      if (!(await details.evaluate(el => el.open))) {
        await details.locator('summary').focus();
        await page.keyboard.press('Enter');
      }
      const row = details.getByText(title, {exact:true}).locator('..');
      assert.equal(await row.getAttribute('data-state'), status);
      const link = row.getByRole('link', {name:status === 'verified-hosted' ? 'Hosted exercise' : 'Local exercise'});
      assert.equal(await link.isVisible(), true);
      await link.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(url => url.pathname.endsWith(path) && url.hash === '#' + anchor);
      const heading = page.locator('#' + anchor);
      assert.equal(await heading.isVisible(), true);
      assert.equal(await heading.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        return bounds.top < innerHeight && bounds.bottom > 0;
      }), true);
      await page.goBack();
    }
    await page.goto(new URL('../practice.html#practice-postgresql-booking',import.meta.url).href);
    const nullLab = page.getByRole('link', {name:'NULL-aware anti-join',exact:true});
    await nullLab.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/postgresql-booking\.html#null-anti-join$/u);
    const sqlFixture = page.locator('#null-anti-join').getByRole('link', {name:'SQL fixture'});
    assert.equal(await sqlFixture.getAttribute('href'), './examples/postgresql-null-anti-join.sql');
    await page.goto(new URL('../syllabus-audit.html',import.meta.url).href);
    const cicd = page.locator('[data-course="cicd-infrastructure"]');
    if (!(await cicd.locator('details').evaluate(el => el.open))) {
      await cicd.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const deploy = cicd.getByText('Run a controlled deployment/registry identity rehearsal', {exact:true}).locator('..');
    assert.equal(await deploy.getAttribute('data-state'), 'verified-local');
    await deploy.getByRole('link', {name:'Local exercise'}).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/cicd-infrastructure\.html#oci-deploy-identity$/u);
    assert.equal(await page.locator('#oci-deploy-identity').count(), 1);
    assert.equal(await page.getByRole('link', {name:'executable rehearsal'}).getAttribute('href'),
      './examples/oci-deploy-identity.py');
    await page.goBack();
    const postgres = page.locator('[data-course="postgresql-booking"]');
    await postgres.locator('summary').focus();
    await page.keyboard.press('Enter');
    assert.ok(await postgres.getByText('Restore a disposable database before a destructive event').isVisible());
    const seo = page.locator('[data-course="seo"]');
    await seo.locator('summary').focus();
    await page.keyboard.press('Enter');
    assert.ok(await seo.getByText('Check redirects, canonicals, sitemap and links together').isVisible());
    const gcp = page.locator('[data-course="gcp-observability"]');
    const details = gcp.locator('details');
    const summary = details.locator('summary');
    const local = details.getByRole('link',{name:'Local exercise'}).first();
    assert.equal(await local.isVisible(),false);
    await summary.focus();
    await page.keyboard.press('Enter');
    assert.equal(await details.evaluate(el => el.open),true);
    assert.equal(await local.isVisible(),true);
    assert.equal(await details.getByText('Needs a separate environment.',{exact:true}).count(),1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1),true);
    await local.click();
    assert.match(page.url(), /gcp-observability\.html#gcp-incident-lab$/u);
    assert.equal(await page.locator('#gcp-incident-lab').count(),1);
    await page.goBack();
    const privacy = page.locator('[data-course="application-security-privacy"]');
    if (!(await privacy.locator('details').evaluate(el => el.open))) {
      await privacy.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const recipe = privacy.locator('li').filter({hasText:'Identify trust boundaries and minimize private data'});
    assert.equal(await recipe.getByRole('link',{name:'Local exercise'}).count(),1);
    await recipe.getByRole('link',{name:'Local exercise'}).click();
    assert.match(page.url(), /application-security-privacy\.html#receipt-data-boundaries$/u);
    const lab = page.locator('#receipt-data-boundaries');
    assert.equal(await lab.getByRole('heading',{name:'Map receipt fields before sharing them'}).count(),1);
    assert.equal(await lab.getByRole('link',{name:'field and recipient map'}).count(),1);
    assert.equal(await lab.getByRole('link',{name:'fixture checks'}).count(),1);
    await page.goBack();
    const tenancy = page.locator('[data-course="multitenant-saas"]');
    if (!(await tenancy.locator('details').evaluate(el => el.open))) {
      await tenancy.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const tenancyRecipe = tenancy.locator('li').filter({hasText:'Identify tenant context, ownership and isolation model'});
    await tenancyRecipe.getByRole('link',{name:'Local exercise'}).click();
    assert.match(page.url(), /multitenant-saas\.html#tenant-context-and-storage$/u);
    const tenancyLab = page.locator('#tenant-context-and-storage');
    assert.equal(await tenancyLab.getByRole('heading',{name:'Lab: resolve the account before choosing storage'}).count(),1);
    assert.equal(await tenancyLab.getByRole('link',{name:'two storage layouts'}).count(),1);
    assert.equal(await tenancyLab.getByRole('link',{name:'fixture checks'}).count(),1);
    await page.goBack();
    const aws = page.locator('[data-course="aws"]');
    if (!(await aws.locator('details').evaluate(el => el.open))) {
      await aws.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const awsRecipe = aws.locator('li').filter({hasText:'Identify region, resource ownership and IAM boundaries'});
    await awsRecipe.getByRole('link',{name:'Local exercise'}).click();
    assert.match(page.url(), /aws\.html#region-owner-iam-lab$/u);
    const awsLab = page.locator('#region-owner-iam-lab');
    assert.ok(await awsLab.getByRole('heading',{name:'Lab: identify the Region, owner and access boundary'}).isVisible());
    assert.equal(await awsLab.getByRole('link',{name:'decision worksheet'}).count(),1);
    assert.equal(await awsLab.getByRole('link',{name:'fixture checks'}).count(),1);
    await page.goBack();
    const kube = page.locator('[data-course="kubernetes-orchestration"]');
    if (!(await kube.locator('details').evaluate(el => el.open))) {
      await kube.locator('summary').focus();
      await page.keyboard.press('Enter');
    }
    const kubeRecipe = kube.locator('li').filter({hasText:'Measure readiness, disruption and capacity on a disposable cluster'});
    const kubeLink = kubeRecipe.getByRole('link',{name:'Local exercise'});
    await kubeLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/kubernetes-orchestration\.html#disruption-capacity$/u);
    const kubeLab = page.locator('#disruption-capacity');
    assert.ok(await kubeLab.getByRole('heading',{name:'Measure scheduling capacity and voluntary disruption'}).isVisible());
    assert.equal(await kubeLab.getByRole('link',{name:'runner'}).count(),1);
    await page.goto(new URL('../practice.html#practice-redis', import.meta.url).href);
    const recoveryLink = page.locator('#practice-redis').getByRole('link', {name:'stream recovery',exact:true});
    assert.equal(await recoveryLink.count(), 1);
    await recoveryLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/redis\.html#stream-pending-recovery$/u);
    assert.equal(await page.locator('#stream-pending-recovery').count(), 1);
    const recoveryDownload = page.getByRole('link', {name:'Redis stream recovery verifier'});
    assert.equal(await recoveryDownload.getAttribute('href'), 'examples/verify-redis-stream-recovery.py');
    assert.notEqual(await recoveryDownload.getAttribute('download'), null);
    await page.goto(new URL('../practice.html#practice-cicd-infrastructure', import.meta.url).href);
    const staleReleaseLink = page.locator('#practice-cicd-infrastructure')
      .getByRole('link', {name:'stale release exercise',exact:true});
    assert.equal(await staleReleaseLink.count(), 1);
    await staleReleaseLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/cicd-infrastructure\.html#stale-release-generation$/u);
    const staleReleaseLab = page.locator('#stale-release-generation');
    assert.equal(await staleReleaseLab.count(), 1);
    const staleReleaseDownload = staleReleaseLab.getByRole('link', {name:'release generation verifier'});
    assert.equal(await staleReleaseDownload.getAttribute('href'), './examples/verify-release-generation.py');
    assert.notEqual(await staleReleaseDownload.getAttribute('download'), null);
    await page.goto(new URL('../practice.html#practice-gcp-observability', import.meta.url).href);
    const metricScopeLink = page.locator('#practice-gcp-observability')
      .getByRole('link', {name:'log metric scope',exact:true});
    assert.equal(await metricScopeLink.count(), 1);
    await metricScopeLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/gcp-observability\.html#log-metric-scope-lab$/u);
    const metricScope = page.locator('#log-metric-scope-lab');
    assert.equal(await metricScope.count(), 1);
    const metricFixture = metricScope.getByRole('link', {name:'synthetic packet and tests',exact:true});
    assert.equal(await metricFixture.getAttribute('href'), './examples/gcp-log-metric-scope.test.mjs');
    await page.goto(new URL('../practice.html#practice-ai-engineering', import.meta.url).href);
    const rankingLink = page.locator('#practice-ai-engineering')
      .getByRole('link', {name:'retrieval ranking',exact:true});
    assert.equal(await rankingLink.count(), 1);
    await rankingLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/ai-engineering\.html#retrieval-ranking-lab$/u);
    const rankingLab = page.locator('#retrieval-ranking-lab');
    assert.equal(await rankingLab.count(), 1);
    assert.equal(await rankingLab.getByRole('link', {name:'regression tests',exact:true})
      .getAttribute('href'), './examples/test_ai_retrieval_ranking.py');
    await page.goto(new URL('../practice.html#practice-postgresql-booking', import.meta.url).href);
    const writeSkewLink = page.locator('#practice-postgresql-booking')
      .getByRole('link', {name:'serializable write skew',exact:true});
    assert.equal(await writeSkewLink.count(), 1);
    await writeSkewLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/postgresql-booking\.html#serializable-write-skew$/u);
    const writeSkewLab = page.locator('#serializable-write-skew');
    assert.equal(await writeSkewLab.count(), 1);
    assert.equal(await writeSkewLab.getByRole('link', {name:'PostgreSQL 17 verifier',exact:true})
      .getAttribute('href'), './examples/postgresql-overlap.py');
    await page.goto(new URL('../practice.html#practice-typescript', import.meta.url).href);
    const patchLink = page.locator('#practice-typescript')
      .getByRole('link', {name:'three-state JSON patch',exact:true});
    assert.equal(await patchLink.count(), 1);
    await patchLink.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/typescript\.html#patch-presence-contract$/u);
    const patchDownload = page.locator('#patch-presence-contract')
      .getByRole('link', {name:'complete patch contract exercise',exact:true});
    assert.equal(await patchDownload.getAttribute('href'), './examples/typescript-patch-contract.mts');
    assert.notEqual(await patchDownload.getAttribute('download'), null);
    t.diagnostic('31 plans, 31 detailed audits, keyboard no-JS interaction and same-guide evidence at 320 CSS px.');
  } finally {
    await browser.close();
  }
});
