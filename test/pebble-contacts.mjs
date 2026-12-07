import assert from 'node:assert/strict';
import {Mesh,NullEngine,Quaternion,Scene} from '@babylonjs/core';
import {PebbleContacts} from '../source/pebble-contacts.js';

const engine=new NullEngine();
const scene=new Scene(engine);
const ground=(x,z)=>.36+.12*x-.22*z;
const contacts=new PebbleContacts(scene,ground);
const a=new Mesh('Shore pebble',scene), b=new Mesh('Second pebble',scene);
const radii=[.055,.026,.034];
a.position.set(.6,ground(.6,.4)+.008,.4);
a.rotationQuaternion=Quaternion.RotationYawPitchRoll(.8,-.24,.1);
b.position.copyFrom(a.position);
b.rotationQuaternion=a.rotationQuaternion.clone();
contacts.add(a,radii);
const original=contacts.pixels.slice();
assert.ok(original.some(v=>v===255) && original.some(v=>v>0 && v<255));
contacts.add(b,radii);
assert.ok(contacts.pixels.some((v,i)=>v>original[i]));
contacts.remove(a);
assert.deepEqual(contacts.pixels,original);
contacts.remove(b);
assert.ok(contacts.pixels.every(v=>v===0));

// Moving a stone cannot leave its old footprint, and a stone held over the
// bank does not occlude the soil even if it projects onto the same texels.
contacts.add(a,radii);
a.position.y+=.18;
contacts.add(a,radii);
assert.ok(contacts.pixels.every(v=>v===0));
a.position.set(-.55,ground(-.55,.1),.1);
contacts.add(a,radii);
assert.ok(contacts.pixels.some(v=>v>0));
assert.ok(contacts.pixels.every((v,i)=>!v || !original[i]));
contacts.dispose();
scene.dispose();
engine.dispose();
