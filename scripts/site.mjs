import {cpSync,readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {Track} from '../game/src/track.js';

const out = '_site/sengit-one-prompt';
const read = file => readFileSync(file,'utf8');
const run = JSON.parse(read('experiment/run.json'));
const brief = read('experiment/prompt.zh.txt');
assert.equal(createHash('sha256').update(brief).digest('hex'),run.briefSha256);
assert.equal(run.main.inputSeries.length,run.main.messages);
assert.equal(Math.max(...run.main.inputSeries),run.main.maxInput);
for (const a of [run.main,run.worker]) assert.equal(a.total,a.freshInput+a.cacheRead+a.output);
assert.equal(run.main.total+run.worker.total,72946879);
assert.equal((run.main.output*1000/run.main.decodeMs).toFixed(2),'51.64');
assert.equal(run.main.inputSeries.findIndex(n=>n>262144)+1,74);
assert(existsSync('game/dist/index.html'),'Build game first');
mkdirSync(out,{recursive:true});
cpSync('site',out,{recursive:true});
// The production GLBs already contain the original textures and geometry.
const packed = ['street_lamp_01','potted_plant_02','covered_car'];
for (const name of packed) assert(existsSync('game/dist/assets/props/'+name+'.glb'));
cpSync('game/dist',out+'/play',{
  recursive:true,
  filter:src=>!packed.some(name=>src.replaceAll('\\','/').endsWith('/assets/models/'+name)),
});
for (const name of ['prompt.zh.txt','run.json']) cpSync('experiment/'+name,out+'/'+name);
cpSync('game/CREDITS.md',out+'/play/CREDITS.md');
cpSync('LICENSE',out+'/play/LICENSE.txt');
const course = new Track();
const pos = f => course.curve.getPointAt(f);
const points = course.curve.getSpacedPoints(150).map(p=>Math.round(p.x)+','+Math.round(p.z)).join(' ');
let map = '<polygon points="'+points+'" fill="none" stroke="#fff9e7" stroke-width="18"/>';
for (const t of [0,.25,.52,.78]) {
  const p = pos(t);
  map += '<circle cx="'+p.x+'" cy="'+p.z+'" r="'+(t?19:32)+'" fill="'+(t?'#fff9e7':'#ff692d')+'"/>';
}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
writeFileSync(out+'/index.html',read('site/index.html').replace('__TRACK__',map).replace('__PROMPT__',escape(brief)));
writeFileSync(out+'/road.js',read('site/road.js').replace('__SERIES__',JSON.stringify(run.main.inputSeries)).replace('__SWITCH__',run.main.smallerWindowMessages));
writeFileSync(out+'/.nojekyll','');
console.log('Pages artifact ready under '+out);
