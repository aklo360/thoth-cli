import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';

// Build the unmodified official Swiss Ephemeris C sources with Emscripten 4.0.23.
const source='vendor/swisseph';
const names=['sweph','swephlib','swedate','swejpl','swemmoon','swemplan','swehouse','swecl','swehel'];
execFileSync(process.env.EMCC||'emcc',[
  ...names.map(n=>`${source}/${n}.c`),'-I'+source,'-o','src/vendor/swisseph.js','-O3','--no-entry',
  '-sEXPORTED_FUNCTIONS=["_swe_set_ephe_path","_swe_julday","_swe_calc_ut","_swe_set_topo","_swe_azalt","_swe_houses_ex","_swe_version","_malloc","_free"]',
  '-sEXPORTED_RUNTIME_METHODS=["ccall","getValue","setValue","UTF8ToString","FS"]',
  '-sALLOW_MEMORY_GROWTH=1','-sMODULARIZE=1','-sEXPORT_ES6=1','-sENVIRONMENT=web,worker',
  '-sFILESYSTEM=1','-sFORCE_FILESYSTEM=1','-sDYNAMIC_EXECUTION=0'
],{stdio:'inherit'});
// Cloudflare supplies the compiled module. Its Worker scope has no location object.
const file='src/vendor/swisseph.js';
writeFileSync(file,readFileSync(file,'utf8').replaceAll('self.location.href','globalThis.location?.href||""'));
