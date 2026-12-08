import {DynamicTexture,Material,Mesh,MultiMaterial,PBRMaterial,Quaternion,Ray,SubMesh,Texture,Vector3,VertexData} from '@babylonjs/core';

const tau=2*Math.PI;
const noise=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};

// A cross-section from the pointed nut to the stem. The cup overlaps the nut
// at its lip and has a separate rough surface, all on one rolling convex hull.
const profile=[
  [-1,.025],[-.90,.31],[-.70,.63],[-.41,.83],[-.04,.93],[.26,.89],[.40,.87],
  [.30,.96],[.37,1],[.43,.99],[.49,.98],[.55,.94],[.61,.92],[.67,.85],
  [.73,.81],[.79,.71],[.85,.62],[.91,.44],[.95,.24],[.96,.082],[1.07,.068],[1.08,.008],
];
const cupStart=7;
const cupRows=profile.slice(cupStart);
function cupWidth(y) {
  const i=cupRows.findIndex(row=>row[0]>=y);
  if (i<=0) return cupRows[i===0 ? 0 : cupRows.length-1][1];
  const [a,ra]=cupRows[i-1],[b,rb]=cupRows[i];
  return ra+(rb-ra)*(y-a)/(b-a);
}
export function acornGeometry(seed,r) {
  const data=new VertexData(),positions=[],colors=[],indices=[],normals=[];
  const segments=40,phase=tau*noise(seed+3),tone=.82+.33*noise(seed+16);
  for (let row=0;row<profile.length;row++) {
    const [y,width]=profile[row],cup=row>=cupStart;
    for (let j=0;j<segments;j++) {
      const angle=j*tau/segments;
      const scale=cup && row>8 && row<19 ? .5+.5*Math.cos(angle*10+Math.PI*Math.floor((row-8)/2)) : 0;
      const groove=cup ? 0 : .008*Math.sin(13*angle+.6*y+phase);
      const radius=width*(1+.024*Math.cos(angle*3+phase)+groove)+(row%2 ? .034*scale : 0);
      positions.push(r[0]*(radius*Math.cos(angle)+.08*y*y),r[1]*y,r[2]*radius*Math.sin(angle));
      const streak=.5+.5*Math.sin(13*angle+.5*Math.sin(3*angle+phase)+.6*y);
      const t=tone*(cup ? .68+.23*scale+.17*noise(seed+row*segments+j) : .84+.16*streak-.10*y);
      const pigment=cup ? [.25,.15,.075] : [.39,.142,.042];
      colors.push(...pigment.map(c=>c*t),1);
      if (!row) continue;
      const a=(row-1)*segments+j,b=(row-1)*segments+(j+1)%segments;
      indices.push(a,a+segments,b,b,a+segments,b+segments);
    }
  }
  const bottom=[];
  for (let j=1;j<segments-1;j++) bottom.push(0,j,j+1);
  indices.unshift(...bottom);
  const cupIndex=(cupStart-1)*segments*6+bottom.length;
  const end=(profile.length-1)*segments;
  for (let j=1;j<segments-1;j++) indices.push(end,end+j+1,end+j);

  // Imbricated scales overlap in offset rows, each with a raised centre
  // and a pale free edge pointing toward the lip of the cup.
  for (let tier=0;tier<5;tier++) {
    const y=.39+tier*.12, count=Math.round(16*cupWidth(y));
    for (let j=0;j<count;j++) {
      const angle=(j+.5*(tier%2))*tau/count+phase, spread=Math.PI/count*1.12;
      const shade=tone*(.75+.30*noise(j+17*tier+seed));
      const start=positions.length/3;
      for (const [a,h,lift,light] of [[0,.104,.003,.80],[-1,.035,.019,.86],[-.72,-.032,.043,.96],
        [0,-.079,.057,1.09],[.72,-.033,.043,1.0],[1,.035,.019,.86],[0,.011,.098,1.15]]) {
        const v=y+h, theta=angle+a*spread;
        const radius=cupWidth(v)*(1+.024*Math.cos(theta*3+phase))+lift;
        positions.push(r[0]*(radius*Math.cos(theta)+.08*v*v),r[1]*v,r[2]*radius*Math.sin(theta));
        colors.push(.27*shade*light,.165*shade*light,.083*shade*light,1);
      }
      for(let k=0;k<6;k++) indices.push(start+k,start+6,start+(k+1)%6);
    }
  }
  VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:true});
  Object.assign(data,{positions,normals,colors,indices});
  return {data,cupIndex};
}

export function acornSize(seed) {
  const width=.066+.010*noise(seed+2);
  return [width,width*(1.37+.17*noise(seed+1)),width*.95];
}

export function restingAcorn(x,z,yaw,seed,ground) {
  const r=acornSize(seed),q=Quaternion.RotationYawPitchRoll(yaw,0,1.25+.28*noise(seed));
  const {positions}=acornGeometry(seed,r).data;
  const offset=new Vector3();
  let y=-Infinity;
  for (let i=0;i<positions.length;i+=3) {
    offset.copyFromFloats(positions[i],positions[i+1],positions[i+2]).applyRotationQuaternionInPlace(q);
    y=Math.max(y,ground(x+offset.x,z+offset.z)-offset.y);
  }
  return {kind:'acorn',p:[x,y,z],q:q.asArray(),seed,r,support:'Editor soil'};
}

export function createAcorn(scene,seed,r) {
  let material=scene.multiMaterials.find(m=>m.name==='Oak fruit');
  if (!material) {
    material=new MultiMaterial('Oak fruit',scene);
    for (const [name,roughness] of [['Acorn shell',.54],['Woody cup scales',.93]]) {
      const part=new PBRMaterial(name,scene);
      part.metallic=0;
      part.roughness=roughness;
      material.subMaterials.push(part);
    }
  }
  const mesh=new Mesh('Fallen acorn',scene);
  const {data,cupIndex}=acornGeometry(seed,r);
  data.applyToMesh(mesh);
  mesh.sideOrientation=Material.CounterClockWiseSideOrientation;
  mesh.material=material;
  mesh.releaseSubMeshes();
  const total=data.indices.length;
  new SubMesh(0,0,mesh.getTotalVertices(),0,cupIndex,mesh);
  new SubMesh(1,0,mesh.getTotalVertices(),cupIndex,total-cupIndex,mesh);
  return mesh;
}

export function readOakLeaves(value) {
  return Array.isArray(value) ? value.filter(p=>p && [p.x,p.z,p.yaw].every(Number.isFinite) &&
    Math.hypot(p.x,p.z)<=1.34 && Number.isSafeInteger(p.seed)) : [];
}

// UVs span the blade from midrib to margin. Each secondary vein forks
// toward a rounded lobe and the finer veins fade into the dry lamina.
function leafMaterial(scene) {
  const mat=new PBRMaterial('Dry oak leaf',scene);
  mat.metallic=0;mat.roughness=.91;mat.backFaceCulling=false;mat.twoSidedLighting=true;
  const tex=new DynamicTexture('Oak venation',{width:256,height:512},scene,true);
  const ctx=tex.getContext();
  ctx.fillStyle='#dcc7a4';ctx.fillRect(0,0,256,512);
  for(let i=0;i<75;i++) {
    const x=256*noise(i+23),y=512*noise(i+173),radius=5+48*noise(i+49);
    const patch=ctx.createRadialGradient(x,y,1,x,y,radius);
    patch.addColorStop(0,'rgba(98,57,32,.25)');patch.addColorStop(1,'rgba(98,57,32,0)');
    ctx.fillStyle=patch;ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }
  for (let i=0;i<2400;i++) {
    const x=noise(i)*256,y=noise(i+2481)*512;
    ctx.fillStyle=i%4 ? 'rgba(86,46,26,.20)' : 'rgba(254,223,153,.20)';
    ctx.beginPath();ctx.ellipse(x,y,.4+noise(i+9)*2,.8+noise(i+16)*4,.4,0,tau);ctx.fill();
  }
  function vein(x,y,ex,ey,width,alpha) {
    ctx.strokeStyle='rgba(101,64,31,'+alpha+')';ctx.lineWidth=width+1.7;
    ctx.beginPath();ctx.moveTo(x+1,y+1);ctx.quadraticCurveTo((x+ex)*.5,(y+ey)*.5+4,ex,ey);ctx.stroke();
    ctx.strokeStyle='rgba(252,225,163,'+alpha+')';ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo((x+ex)*.5,(y+ey)*.5+3,ex,ey);ctx.stroke();
  }
  for(let k=0;k<5;k++) for(const side of [-1,1]){
    const y=477-k*83+(side>0?4:0);
    vein(128,y,128+side*121,y-41,2.1,.76);
    for(let j=1;j<=4;j++) vein(128+side*j*22,y-j*7,128+side*(j*22+24),y-j*7-19,.9,.43);
  }
  vein(128,512,128,2,2.7,.85);
  tex.update();mat.albedoTexture=tex;
  return mat;
}

const leafPigments=[[.60,.34,.108],[.33,.16,.057],[.55,.21,.060],[.43,.30,.12],[.29,.145,.073]];
function leafDimensions(seed) {
  const length=.27+.13*noise(seed);
  return {length,width:length*(.22+.045*noise(seed+7))};
}
// A rounded lobe leans toward the apex and returns into a narrow sinus.
// The two margins progress independently so opposing lobes rarely align.
const lobeCurves=[
  [[.45,0],[.47,.28],[.92,.25],[.99,.56]],
  [[.99,.56],[1.06,.83],[.96,1.02],[.79,.96]],
  [[.79,.96],[.65,.92],[.43,.79],[.45,1]],
];
function bladeEdge(t,side,seed) {
  const lobes=4+Math.floor(2*noise(seed+2));
  const phase=t*lobes+.12+side*.075+.035*Math.sin(6*t+seed);
  const f=phase-Math.floor(phase);
  const part=Math.floor(3*f),u=3*f-part,h=1-u;
  const [a,b,c,d]=lobeCurves[part];
  const bezier=k=>h*h*h*a[k]+3*h*h*u*b[k]+3*h*u*u*c[k]+u*u*u*d[k];
  const taper=Math.sin(Math.PI*t)**.60;
  return {width:taper*bezier(0)*(.84+.3*t),forward:taper*(bezier(1)-f)/lobes};
}

export function createOakLeaves(scene,glass,shadows,heightAt,radiusAt,supports) {
  let material;
  const placed=new Map();
  function settle(mesh,pose) {
    const {seed,yaw}=pose,{length,width}=leafDimensions(seed);
    const limit=Math.max(0,Math.min(1.32,radiusAt(heightAt(pose.x,pose.z)+.08))-.63*length);
    const inset=Math.min(1,limit/(Math.hypot(pose.x,pose.z)||1));
    const x=pose.x*inset,z=pose.z*inset,base=heightAt(x,z);
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const rocks=supports().filter(m=>m.isEnabled() && Math.hypot(m.getBoundingInfo().boundingBox.centerWorld.x-x,m.getBoundingInfo().boundingBox.centerWorld.z-z)<m.getBoundingInfo().boundingSphere.radiusWorld+length*.65);
    // Probe both margins and the spine. The blade bridges the spaces
    // between these supports rather than folding down every rock crevice.
    const supportsY=[];
    for(let j=0;j<=4;j++) {
      const row=[];
      for(const k of [-1,0,1]) {
        const dx=k*width*.8,dz=(j/4-.5)*length;
        const wx=x+c*dx+s*dz,wz=z-s*dx+c*dz;
        let y=heightAt(wx,wz);
        if(rocks.length) {
          const ray=new Ray(new Vector3(wx,3,wz),Vector3.Down());
          for(const rock of rocks) {
            const hit=ray.intersectsMesh(rock);
            if(hit.hit) y=Math.max(y,hit.pickedPoint.y);
          }
        }
        row.push(y);
      }
      supportsY.push(row);
    }
    const positions=[],colors=[],indices=[],uvs=[],normals=[];
    const pigment=leafPigments[Math.abs(seed)%leafPigments.length];
    const strips=60,across=8, curl=noise(seed+3),tip=noise(seed+5);
    const rowWidth=across+1;
    for (let j=0;j<=strips;j++) {
      // The first two rows form the narrow petiole.
      const t=Math.max(0,(j-2)/(strips-2)),v=j<2 ? .095*j/2 : .095+.905*t;
      const bend=(.045+.03*curl)*length*Math.sin(Math.PI*v)*Math.sin(t*3+seed);
      const left=bladeEdge(t,-1,seed),right=bladeEdge(t,1,seed);
      for(let i=0;i<=across;i++) {
        const u=2*i/across-1;
        const edge=u<0 ? left : right;
        const w=j<2 ? .0022 : Math.max(.0013,width*edge.width);
        const dx=bend+u*w,dz=(v-.5)*length+length*Math.abs(u)*edge.forward;
        const col=Math.max(0,Math.min(2,1+dx/(width*.8))),lo=Math.min(1,Math.floor(col)),f=col-lo;
        const row=Math.min(3,Math.floor(v*4)),blend=v*4-row;
        const rowY=r=>r[lo]+(r[lo+1]-r[lo])*f;
        const bed=rowY(supportsY[row])*(1-blend)+rowY(supportsY[row+1])*blend;
        const wx=x+c*dx+s*dz,wz=z-s*dx+c*dz;
        const roll=(.012+.042*curl)*u*u*(.70+.50*u*Math.sin(4*t+seed))*(w/width);
        const cupping=roll+.005*(1-Math.abs(u))*Math.sin(Math.PI*t);
        const lift=(.015+.066*tip)*t**4+.008*(1-v)**4;
        positions.push(dx,Math.max(heightAt(wx,wz)-.001,bed)-base+.003+cupping+lift,dz);
        uvs.push(.5+.495*u,t);
        const shade=(j<2?.62:1)*(.78+.16*Math.sin(t*Math.PI)+.12*Math.sin(19*t+3*u+seed))*(1-.19*Math.abs(u)**4);
        colors.push(...pigment.map(channel=>channel*shade),1);
        if(j && i) {
          const d=j*rowWidth+i,a=d-rowWidth-1;
          indices.push(a,d-1,a+1,a+1,d-1,d);
        }
      }
    }
    const data=new VertexData();
    VertexData.ComputeNormals(positions,indices,normals,{useRightHandedSystem:true});
    Object.assign(data,{positions,colors,uvs,normals,indices});data.applyToMesh(mesh);
    mesh.position.set(x,base,z);mesh.rotation.y=yaw;mesh.computeWorldMatrix(true);
  }
  function add(pose) {
    const mesh=new Mesh('Fallen oak leaf',scene);
    mesh.material=material ??=leafMaterial(scene);
    mesh.sideOrientation=Material.CounterClockWiseSideOrientation;
    mesh.receiveShadows=true;
    placed.set(mesh,pose);settle(mesh,pose);
    shadows.addShadowCaster(mesh);glass.addContents?.([mesh]);
  }
  function remove(mesh) {
    placed.delete(mesh);shadows.removeShadowCaster(mesh);glass.removeContents?.([mesh]);mesh.dispose();
  }
  return {placed,add,remove,settle,settleAll(){for(const [mesh,pose] of placed) settle(mesh,pose);}};
}

// Fine decaying leaf fragments interrupt the coarse clod texture of the
// other beds. Draw across tile edges so the litter repeats without a seam.
export function createLeafMouldTexture(scene) {
  const size=512,tex=new DynamicTexture('Oak woodland · leaf mould',size,scene,true);
  const ctx=tex.getContext();
  tex.wrapU=tex.wrapV=Texture.WRAP_ADDRESSMODE;
  ctx.fillStyle='#543e31';ctx.fillRect(0,0,size,size);
  for(let i=0;i<12000;i++) {
    const x=size*noise(i+1),y=size*noise(i+1777),fiber=i%17===0;
    const length=fiber ? 2+8*noise(i+61) : .6+3.4*noise(i+61);
    const width=length*(fiber ? .09+.16*noise(i+143) : .34+.65*noise(i+143));
    const a=tau*noise(i+17),dx=Math.cos(a),dy=Math.sin(a);
    const shade=noise(i+203),v=shade*38+(fiber ? 14 : 0);
    ctx.fillStyle='rgb('+[55+v,41+.77*v,31+.52*v].map(Math.round).join(',')+')';
    for(const ox of (x<length ? [0,size] : x>size-length ? [0,-size] : [0])) {
      for(const oy of (y<length ? [0,size] : y>size-length ? [0,-size] : [0])) {
        const cx=x+ox,cy=y+oy;
        ctx.beginPath();ctx.moveTo(cx-length*dx,cy-length*dy);
        ctx.lineTo(cx+.22*length*dx-width*dy,cy+.22*length*dy+width*dx);
        ctx.lineTo(cx+length*dx,cy+length*dy);
        ctx.lineTo(cx-.35*length*dx+.7*width*dy,cy-.35*length*dy-.7*width*dx);
        ctx.closePath();ctx.fill();
      }
    }
  }
  tex.update();
  return tex;
}
