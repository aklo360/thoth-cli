// Regenerate cli-reference.json: --json output of a built thoth CLI for the commands the CLI computes in TypeScript.
// Run: node make-cli-reference.mjs <path to packages/cli/dist/bin.js>   (with thoth-core on PATH, e.g. packages/core/.venv/bin)
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const bin=process.argv[2];if(!bin)throw new Error('Give the path to the built CLI (packages/cli/dist/bin.js).');
const cases={
  electional:['electional','--start','2026-03-01','--end','2026-03-14'],
  gematria:['gematria','Thoth'],
  gematria_compare:['gematria','Thoth','--compare','Hermes','--system','hebrew-standard'],
  gematria_lookup:['gematria-lookup','93'],
  numerology:['numerology','--name','Ada Lovelace','--date','1815-12-10'],
  numerology_year:['numerology-year','--date','1990-06-15','--target-date','2026-03-10'],
};
const out={};
for(const[name,args]of Object.entries(cases)){
  const text=execFileSync('node',[bin,...args,'--json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']});
  out[name]={args,output:JSON.parse(text.slice(text.indexOf('{')))};
}
out.version=execFileSync('node',[bin,'--version'],{encoding:'utf8'}).trim().split('\n').pop();
writeFileSync(new URL('cli-reference.json',import.meta.url),JSON.stringify(out)+'\n');
console.log('wrote',Object.keys(cases).length,'cases from thoth-cli',out.version);
