import test from 'node:test';
import assert from 'node:assert/strict';
import {scenario,posterFields,posterIds,prompts,unresolved} from '../js/journey-model.js';
const base={model:'physical',produced:'20',sold:'20',price:'100',unit:'60',fixed:'1000'};
test('production charges include unsold inventory',()=>{
 assert.deepEqual(scenario(base),{cost:2200,income:2000,balance:-200,inventory:0});
 assert.equal(scenario({...base,price:'١٢٠'}).balance,200);
 assert.deepEqual(scenario({...base,sold:10}),{cost:2200,income:1000,balance:-1200,inventory:10});
 assert.equal(scenario({...base,produced:10,sold:10,price:120}).balance,-400);
 for(const change of [{sold:21},{price:''},{unit:'-1'},{fixed:'1.111'},{produced:20.1}])assert.equal(scenario({...base,...change}),null);
});
test('recurring charges, hybrid, social and invalid users',()=>{
 const app={...base,model:'app',users:10,paying:5,rate:'٣٫٥٠',service:10,months:2};
 assert.equal(scenario(app).balance,-985);
 assert.equal(scenario({...app,model:'hybrid'}).balance,-185);
 assert.equal(scenario({...app,paying:11}),null);
 assert.equal(scenario({...app,model:'social',funding:900}).balance,-100);
});
test('explicit clears and missing evidence never become answers',()=>{
 assert.deepEqual(unresolved({name:''},{name:'old',other:'a'}),{name:'',other:'a'});
 const values=posterFields({},{drafts:{8:{data:{action1:'x',status1:'missing'}},11:{data:{change1:'x',state1:'planned'}}}},{});
 assert.equal(new Set(posterIds).size,23);
 assert.deepEqual(values,Array(23).fill(''));
});
test('route outputs and aspect ratios',()=>{
 for(const [route,ratios] of Object.entries({app:['9:16','9:16','9:16'],website:['16:9','16:9','16:9'],physical:['1:1','1:1'],hybrid:['1:1','9:16','16:9']})){
 assert.deepEqual(prompts({}, {},{route}).map(p=>p.split('\n')[0].split(' ').pop()),ratios);
 }
});
