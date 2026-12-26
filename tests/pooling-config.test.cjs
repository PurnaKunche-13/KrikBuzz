const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('migration connection separate from runtime',()=>{assert.match(read('apps/api/prisma/schema.prisma'),/directUrl\s*=\s*env\("DIRECT_URL"\)/);assert.match(read('render.yaml'),/preDeployCommand: sh \/app\/infra\/migrate.sh/);assert.match(read('Dockerfile'),/CMD \["node","dist\/main.js"\]/);});
test('local compose has migration dependency',()=>{assert.match(read('docker-compose.yml'),/condition: service_completed_successfully/);assert.match(read('docker-compose.yml'),/DIRECT_URL:/);});
