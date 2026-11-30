# Pocket Landscape · 蕨间小径

**简体中文** · [English](README.en.md)

一个可以捧在手里转动的数字微景观。粉脉网纹草和蕨叶从玻璃杯口探出，一只陶土狐狸坐在卵石小径旁。沿杯壁往下看，还能看到苔坡下面的泥土和排水石。

![玻璃缸全景，粉脉网纹草、蕨叶和陶土狐狸围绕弯曲的卵石小径](docs/preview.png)

## 打开景观

在仓库根目录运行以下命令。构建会把 Babylon.js、模型、贴图和环境光打包进同一个网页。

```sh
npm ci
npm run build
```

部署到网站时，运行 `npm run build:web`，将 `dist/` 下的 `index.html` 和 `assets/` 放在同一目录。浏览器按需下载动物模型。

用支持 WebGL 2 的浏览器打开生成的 `index.html` 即可离线观察。拖动旋转视角，滚轮或双指缩放。

打开天气旁的风格菜单，可直接选择自然、动漫、植物水彩、纸雕剧场、定格黏土、铜版植物图谱或蓝晒标本，预览和编辑时都可用。每种风格都覆盖整幅场景，包括缸外的窗框、书和台灯。水彩将邻近色块晕开，在暗边积色，保留纸纹和瓶沿的浅色弧光。纸雕用分层色阶、亮切边和贴边阴影表现纸张厚度。缸内，纸雕把网纹草的叶脉和折面化成色块，让苔丘显出叠纸边缘；转动瓶子时，浅水洼会像折过的银纸一样反射窗光和台灯。定格黏土以哑光、指腹压纹和每秒 12 个姿势表现摆动的植物。铜版用棕墨排线刻画明暗，给粉色叶脉留一点胭脂色。蓝晒以普鲁士蓝和近白的叶影表现标本。

点底部铅笔，就能在当前视角和天气下编辑「蕨间小径」的工作副本。首次使用时，铅笔旁会提示正在准备工具。点眼睛回到原景，再点铅笔可继续上次的编辑。用手掌工具先选景石、小径里的单颗卵石、植物或狐狸，再点地面放下，也可按 Delete 或 Backspace 删除选中物件。用橡皮擦点原有苔床可局部露出泥土，再用植物工具重新点种。在文件夹图标的作品菜单里，可以另存命名副本、打开先前的作品，或从原景新建。每个版本在当前浏览器里独立保存。

在编辑器的作品菜单选择「从卵石坡新建」，即可从坡上撒石。用手形工具点坡脚的景石，再点土面放到新位置，可以观察下一把卵石的路线。

用水滴工具点土面可以放置或移动一处浅水洼。水边的堆土笔刷会缩小，沿岸点一下可填出浅滩，在水中央点一下可堆出小岛。转动视角能看到窗扇在水面上的倒影。

在作品菜单里点带加号的瓶子打开空瓶造景台，可选择广口瓶、斜口球形苔景缸或软木塞收肩瓶。用底部工具点按缸内堆土。在斜口球缸里，沿前侧低口添土，土坡会铺开，越过杯沿的土团会落到桌面并逐渐积成一堆。用橡皮擦点桌上的土堆即可局部清理。添土和擦除都可以撤销。点石头图标可选撒一把卵石或放一块景石，景石可用移动工具重新摆放。撒卵石时，轻点落下 8 颗，按住看落点上的数量增加，松手可一次撒下最多 24 颗。点叶片图标可选择绒毯苔或团苔，再点土面种下。绒毯苔沿坡铺展，适合点缀开阔的石床。团苔在石旁隆起，两种可以混种。菜单中也可选蕨类或粉脉网纹草。用橡皮擦点叶片可移除整株植物，也可移除卵石、苔团或土丘。点瓶塞图标可将它放在瓶旁或盖回瓶口，移动动物等编辑操作会保留开合状态。瓶型和布局保存在当前浏览器。

在造景台点底部爪印，选狐狸、卧姿小鹿或刺猬，再点地面放下。可以摆放多只。用手掌工具选中动物，再点地面移动；点动物缩略图可替换摆件，点弧形箭头或按 Q / E 可转动 15°。橡皮擦可移除动物。底部的撤销和重做按钮按操作回退或恢复，一次撒出的卵石算一步。也可用 ⌘ / Ctrl + Z 撤销，配合 Shift 重做。当前布局会自动保存，撤销记录保留在本次编辑中。

点顶部的太阳、雨云或月亮切换晨光、阴雨和夜景。在编辑模式下，用手掌工具点选台灯或整摞书，再点瓶旁空出的桌面即可移动。夜景中，桌边的阅读灯从侧后方照亮苔坡与植物，暖色光斑落在桌面上，窗外只剩一层冷色暮光。阴雨天里，微弱的灰蓝色窗光勾出杯沿和叶片轮廓，桌面朝室内渐暗。小水珠附在窗上，相遇后会合并；较重的水滴沿玻璃滑落，遇到阵风会略微偏斜，扫开细珠，拖出短暂相连的湿痕；水膜渐淡后，弯曲的路径上留下细珠。启用系统的「减少动态效果」时，雨滴保持静止。

![小鹿卧在苔坡上，左上角的动物选择面板展示三款陶土摆件](docs/animal-controls.jpg)

![雨天的窗边微景观，窗玻璃上有水滴，桌上的狐狸和苔面仍然清晰](docs/rain-window.jpg)

![夜景中，台灯从右侧照亮苔坡和小径，窗外透出微弱冷光](docs/night-lamp.jpg)

## 渲染技术

| 看哪里 | 如何渲染 |
| --- | --- |
| 杯壁、卷口与厚底 | Babylon.js 分别旋转截面曲线生成三部分几何体。桌面高画质模式用一张半分辨率、线性半浮点渲染目标捕捉缸内景物。薄壁着色器按厚度和入射角计算折射偏移与吸收，卷口和底足的 PBR 材质共用这张纹理。转动视角时，HDR 环境反射和窗光高光沿圆角移动。[玻璃实现](source/glass.js) |
| 窗光与投影 | 棚拍 HDR 提供环境光和反射，方向光模拟窗光。缸后有带薄窗台和单根偏侧竖梃的立体窗框，独立的窗玻璃位于柔焦远景前方。穿过实际窗面的晨光驱动 2048 × 2048 的 PCSS 软阴影贴图，缸内物体和桌面共用实时投影。窗梃的柔影沿同一方向投到桌面。玻璃底部附近的亮弧由方向光驱动的着色器近似焦散。[场景灯光](source/scene.js) |
| 网纹草、蕨叶与长叶 | 叶片的漫透射保留原有色素。网纹草表面的高光柔和，蕨叶带一层很轻的蜡质反光。程序化叶片的中脉比边缘透光少。两丛蕨的羽片法线向各自的冠形轻微靠拢，根部用顶点色压暗；远处细羽片的透明裁切随纹理缩小程度补偿。[植物着色](source/foliage.js) · [同机位对照](docs/foliage-detail.jpg) |
| 苔床、石径与排水层 | 陶土摆件前方有几团高矮错落的苔丘，低垂的网纹草遮住石径后方的一段弯道。杯壁附近局部可见垂苔，以及嵌入排水石缝的细土。小径上的扁石部分埋入坡面，底部较粗的排水石沿内壁错叠。真实几何决定轮廓和孔隙，颜色、法线和粗糙度贴图负责近处的颗粒感。土石交界局部压暗并降低粗糙度，呈现湿润感。[苔床](source/terrarium-floor.py) · [小径](source/path-gravel.py) · [排水层](source/drainage.js) |

相机默认启用轻微景深，焦平面跟随小径旁的陶土摆件。旋转或拉近镜头时，摆件周围的苔藓保留纹理，远处窗框和雨滴逐渐柔化。

[苔簇和沿杯土层，同机位前后对比](docs/moss-soil-comparison.jpg)

苔坡上方有一层贴地薄雾。雾层依地形高度起伏，向杯壁渐隐，晨光下很淡，雨天更明显。渲染时共用缸内物体的深度遮挡，也参与杯壁折射。可用 `?mist=0` 关闭这层雾做同机位对照。[雨天对照，左无雾、右有雾](docs/moss-mist.jpg)

高画质模式下，凝雾和水珠附着在杯壁上。系统启用「减少动态效果」时，水珠保持静止。触屏粗指针设备或缺少所需半浮点纹理支持的设备使用轻量 Fresnel 玻璃。可用 `?glass=lightweight` 对照两种效果。[玻璃近景与实现笔记](docs/glass-optics.md)

![杯口和厚底的同机位对照，左为调整前，右为调整后](docs/glass-detail.jpg)

## 在 Blender 中编辑

`woodland.blend` 和 `woodland.glb` 是基础内景，`woodland-specimens.blend` 和 `woodland-specimens.glb` 包含完整的扫描植物版。网页从基础 GLB 加载共用的地形、景石和摆件，再从 `source/assets/specimens/plants.glb` 加载前景网纹草和两丛蕨类。可直接使用仓库内的资产构建网页。

要从头生成基础内景，在仓库根目录运行以下命令。纹理脚本需要 Python 和 Pillow，`blender` 可替换为本机可执行文件的路径。

```sh
cd source
python3 textures.py ./textures
blender -b -P model.py -- "$PWD/textures" "$PWD/.."
cd ..
```

要重新生成扫描植物版，将 Sketchfab 原始 ZIP 内的 source 压缩包解开，把下方的路径替换为包含 `model.glb` 和贴图的目录。在仓库根目录执行。

```sh
blender -b -P source/specimens.py -- "/path/to/extracted/scan" "$PWD"
npm run build
```

## 素材与造景参考

- **桌面书摞**的三种装帧（布脊硬壳、平装、布面精装）均由 irma-book 生成，布纹、植物纹样和纸边材质由本项目制作。[irma-book（MIT）](https://github.com/fabiosantaniellobruun/irma-book)
- **粉脉网纹草**来自 harenil 的 Pink Angel Fittonia 摄影扫描。模型经过缩放、旋转和定位，简化后清除了叶片间的扫描补面，保留 44,910 个三角形，漫反射贴图从 8K 缩为 2K。离线网页的素材元数据也包含作者与许可链接。[原作品](https://sketchfab.com/3d-models/pink-angel-fittonia-130670511c9144b6ac8aeb7b9f00482c) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **蕨类**采用 Rico Cilliers 和 Rob Tuytel 的 Fern 02 中 B、C 两丛，按杯体调整了尺寸和朝向。靠壁羽片绕各自叶柄向内转，在杯口内侧留出间隙，保留下垂的轮廓。[Fern 02](https://polyhaven.com/a/fern_02) · [CC0](https://polyhaven.com/license)
- **六块景石**来自 Kless Gyzen 的 Rock Moss Set 01。六种石形分别简化、旋转并埋入苔床。颜色贴图降低了棕色饱和度，保留苔斑、法线和粗糙度细节。[Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) · [CC0](https://polyhaven.com/license) · [景石近景](docs/outcrop-detail.jpg)
- **苔面与泥土**分别使用 ambientCG 的 Moss 003 和 Poly Haven 的 Brown Mud Rocks 01。前者提供颜色、法线和高度细节，后者提供土壤粗糙度。土粒的颜色与法线来自同一份程序生成的高度图。[Moss 003](https://ambientcg.com/a/Moss003) · [ambientCG CC0](https://docs.ambientcg.com/license/) · [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) · [Poly Haven CC0](https://polyhaven.com/license) · [小径与排水层近景](docs/pebble-detail.jpg)
- **窗上雨滴**采用 Lucas Bebber 为 Codrops 绘制的水滴形状与折射方向贴图。水量图记录水滴的厚度和覆盖范围，着色器在滴内采样另一张更清晰的窗外照片。[Rain & Water Effect Experiments](https://github.com/codrops/RainEffect)
- **窗外晨景**截取自 Greg Zaal 的 Spruit Sunrise 全景照片，经过柔焦和降饱和处理。[Spruit Sunrise](https://polyhaven.com/a/spruit_sunrise) · [CC0](https://polyhaven.com/license)
- **环境光**采用 Sergej Majboroda 的 Studio Small 09。[Studio Small 09](https://polyhaven.com/a/studio_small_09) · [CC0](https://polyhaven.com/license)
- **陶土摆件**使用项目作者提供的狐狸、小鹿和刺猬模型。两款新摆件各简化至 33,000 个三角形，使用 1K 贴图；离线页面在首次选中时解码对应的 GLB。造景参考了苔むすび的微缩山道和カキクケ苔的白砂小径。[階段の風景](https://kokemusubi-shop.com/products/kaidanll_selectfigure) · [流木の隠れ家と森の番人](https://minne.com/items/46157867)

![粉脉网纹草近景，可见叶脉、卷曲的叶缘与下方的苔床](docs/leaf-detail.png)
