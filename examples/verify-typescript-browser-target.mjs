// Helper for verify-typescript-browser-package.py; installed with the existing pinned workshops.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import esbuild from './react-optimistic/node_modules/esbuild/lib/main.js';
const {build}=esbuild;
assert.equal(esbuild.version,'0.28.2');
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';

const folder=process.argv[2];
const buildFor=platform=>build({
  absWorkingDir:folder,entryPoints:[join(folder,'browser.ts')],bundle:true,platform,
  format:'iife',write:false,metafile:true,logLevel:'silent',
});
const browserPackage=await buildFor('browser');
const wrongPackage=await buildFor('node');
function branch(bundle) {
  const sources=Object.keys(bundle.metafile.inputs)
    .map(file=>file.replaceAll('\\','/'))
    .filter(file=>/node_modules\/@training\/responsive-ticket-layout\/dist\/(browser|node)\.js$/u.test(file));
  assert.equal(sources.length,1);
  return sources[0].split('/').at(-1);
}
assert.equal(branch(browserPackage),'browser.js');
assert.equal(branch(wrongPackage),'node.js');

const browser=await chromium.launch({chromiumSandbox:true,
  ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
try {
  const context=await browser.newContext();
  await context.route(/^https?:/u,request=>request.abort());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const check=async(bundle,width,expected)=>{
    await page.setViewportSize({width,height:800});
    await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><output></output>');
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    assert.equal(await page.locator('output').textContent(),expected);
  };
  await check(browserPackage,320,'browser:compact');
  await check(browserPackage,1000,'browser:wide');
  await check(wrongPackage,320,'node:wide');
  assert.deepEqual(errors,[]);
  console.log('PASS: esbuild '+esbuild.version+', Chrome '+browser.version()+' executes browser branch at both widths; wrong bundler activates differing Node behavior.');
} finally { await browser.close(); }
