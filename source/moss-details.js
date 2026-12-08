import {Matrix,Mesh,Quaternion,Vector3,VertexData} from '@babylonjs/core';
import {branchletShape} from './moss-branchlets.js';

function capsuleShape() {
  const positions=[], colors=[], indices=[];
  // A curved seta ends in a nodding capsule. Tilt its cross sections with the
  // centerline so the ochre head reads from the side and from above.
  const rings=[
    [0,0,.026,[.07,.052,.016]], [.38,.018,.018,[.17,.084,.025]],
    [.76,.082,.016,[.24,.095,.030]], [.89,.18,.023,[.27,.105,.027]],
    [.92,.22,.050,[.17,.072,.022]], [.94,.30,.071,[.39,.18,.048]],
    [.93,.395,.045,[.46,.24,.069]], [.915,.45,.012,[.24,.112,.032]],
  ];
  for (const [i,[y,z,r,color]] of rings.entries()) {
    const prev=rings[Math.max(0,i-1)], next=rings[Math.min(i+1,rings.length-1)];
    const dy=next[0]-prev[0],dz=next[1]-prev[1],len=Math.hypot(dy,dz);
    for (let j=0;j<6;j++) {
      const angle=j*Math.PI/3, side=r*Math.sin(angle);
      positions.push(r*Math.cos(angle),y-side*dz/len,z+side*dy/len);
      colors.push(...color,1);
      if (!i) continue;
      const a=i*6+j,b=i*6+(j+1)%6;
      indices.push(a-6,b,a,b-6,b,a-6);
    }
  }
  return Object.assign(new VertexData(),{positions,colors,indices});
}

export function creepingFrondShape() {
  const twig=branchletShape();
  twig.colors=[];
  for (let i=1;i<twig.uvs.length;i+=2) {
    const tip=twig.uvs[i];
    twig.colors.push(.033+.22*tip,.083+.28*tip,.020+.068*tip,1);
  }
  return twig;
}

// A low leafy shoot. The shoulders curve back around the midrib, giving each
// leaf a cupped, blunt tip that reads even when viewed almost edge-on.
function leafyShootShape() {
  const positions=[],colors=[],indices=[];
  function leaf(x,y,z,dx,dy,dz,width) {
    const i=positions.length/3,run=Math.hypot(dx,dz);
    for (const [t,side,ridge,light] of [[0,0,0,.05],[.38,1,0,.42],[.75,.88,.03,.69],
      [1,0,.06,.93],[.77,-.76,.02,.60],[.37,-.84,0,.32],[.54,0,.085,.75]]) {
      positions.push(x+t*dx-side*width*dz/run,y+t*dy+ridge*Math.min(1,2.4*run),z+t*dz+side*width*dx/run);
      colors.push(.028+.155*light,.078+.24*light,.029+.055*light,1);
    }
    for (let k=0;k<6;k++) indices.push(i+k,i+(k+1)%6,i+6);
  }
  // Two staggered sprays share a root. Shorter, wider terminal leaves keep
  // the fork legible from above without the silhouette of a miniature fern.
  function sprig(startZ,yaw,size,count) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    function blade(t,dx,dy,dz,w) {
      leaf(s*t*size,.17*t*size,startZ+c*t*size,(c*dx+s*dz)*size,dy*size,(c*dz-s*dx)*size,w*size);
    }
    blade(0,0,.15,.83,.021);
    for (let i=0;i<count;i++) {
      const t=i/count,side=i%2 ? 1 : -1;
      blade(.075+.59*t,side*(.22-.055*t),.12+.07*t,.15+.035*t,.089-.016*t);
    }
    blade(.65,.035,.16,.218,.095);
  }
  sprig(0,.33,.81,5);
  sprig(.09,-.97,.62,4);
  return Object.assign(new VertexData(),{positions,colors,indices});
}

export function createMossDetails(scene,material,leafyShoots=false) {
  const at=new Vector3(), scale=new Vector3(), spin=new Quaternion(), matrix=new Matrix();
  function batch(name,data) {
    data.normals=[];
    VertexData.ComputeNormals(data.positions,data.indices,data.normals,{useRightHandedSystem:scene.useRightHandedSystem});
    const mesh=new Mesh(name,scene);
    data.applyToMesh(mesh);
    mesh.material=material;mesh.receiveShadows=true;mesh.isPickable=false;
    const matrices=[], colors=[];
    return {mesh,
      add(x,y,z,size,yaw,pitch,warmth,width=size) {
        at.set(x,y,z);scale.set(width,size,size);
        Quaternion.RotationYawPitchRollToRef(yaw,pitch,0,spin);
        Matrix.ComposeToRef(scale,spin,at,matrix);
        matrices.push(...matrix.m);
        colors.push(.80+.36*warmth,.94+.10*warmth,.81-.13*warmth,1);
      },
      flush() {
        const transforms=Float32Array.from(matrices), tints=Float32Array.from(colors);
        mesh.setEnabled(transforms.length>0);
        if (transforms.length) {
          mesh.thinInstanceSetBuffer('matrix',transforms,16,true);
          mesh.thinInstanceSetBuffer('color',tints,4,true);
        }
        matrices.length=colors.length=0;
        return {mesh,matrices:transforms,colors:tints};
      }
    };
  }
  const details={runners:batch('Moss · creeping fronds',creepingFrondShape()),capsules:batch('Moss · ochre capsules',capsuleShape())};
  if (leafyShoots) details.leafy=batch('Moss · leafy shoots',leafyShootShape());
  return details;
}
