// Keeps one version of the app for use with no internet. scripts/site.py fills in the version and the files.
const VERSION = "v2.0.0";
const FILES = {
 "css/app.css": "002b5d9c77a2c35f760160f9ca8ed77c24476c3c68baba508160226d06fdc584",
 "index.html": "1ca2ab9a8a39b2a34438acf302568e802494c3b4deeeb74d8822775f43d4c51a",
 "js/advice/common/answers.js": "cf5227d16f6f6d3ecd27c2fc4b8de75147438691a513c77cda4c11cd02219eba",
 "js/advice/common/checks.js": "04e1ba6c6fc12fe7529536bc8e10395e6dd46140aee215b33cedd77b1fbc3d6a",
 "js/advice/common/rules.js": "b2bc65595fbd59e9a35bb71d8eca44055954b7c0b79c1a6d3063cd6e9d03f476",
 "js/advice/common/shared.js": "7291590dd17f1f3c3f18c68c0a3fc5a8640e0bf9a41a25dc445af5d87a38d276",
 "js/advice/sf6/ready.js": "03513d89f11be5e7a53638b1c791ec86b0394560fa286e65d408efce9412b9a2",
 "js/advice/sf6/rules.js": "23fe922fc69317c6ad7cfa9cd62b1408bfbf96677e1b21ecd0596948ab1e2379",
 "js/advice/tekken8/cards.js": "267daa7e555de5132b2b1a4388816054bb0b3a20ed2a555ae400bd3a5f58bf02",
 "js/advice/tekken8/offence.js": "09d1152d1a2e041dc175fe643b3175043167e38b04cfdbc8975b15aa6840b9e4",
 "js/advice/tekken8/ready.js": "635031b52f6612b4aed622badc435224f9194bf6a336241f8c5c86a98aaae1ab",
 "js/advice/tekken8/suggest.js": "cd2a10d952fdd56ff67291fc1a0a7af6c79f40ff24509563c09c81112db23674",
 "js/core/catalog.js": "73c92a5eb5f67cc203b3e9c9e172a02768ee23131a0d46bad842f872adbc0586",
 "js/core/games.js": "9a957f8cb3cd853defef3272e386838ebe5208fc0bb0a6e1cc91ff069c1efde1",
 "js/core/import.js": "821f0f3945102dc3e17a50a824196efa94d130e9559fca0633f7e5b7b5d3c61c",
 "js/core/model.js": "6f13ac5ac6b70bdba616524aa13f177b04b6c7e5db0112be98fc9309568eb181",
 "js/core/pack.js": "1d62060ced4cb06facc4160a46589b7c0defea7bfda16f2692ab4fc535507767",
 "js/core/packfiles.js": "9618e7710a21a91be7c4a8def6c49dd25e9b0d03231817ccf71e6fe1271c1503",
 "js/core/split.js": "a9593c474798fe67d94543de898e4da2cb3751f8510483f2a2998d957ba1cfc4",
 "js/core/store.js": "3f306179be58cb9fd8d201fad2066d16d9ed1bbb4013d6f7912cd89cdcac1520",
 "js/packs/files.js": "3af10db1d01f045849d073e8c142718d06cf3402bf038f1c69fea5f388a1e5c2",
 "js/packs/sf6/characters/a-k-i.js": "de79fd3a98db2f456657b111b652a0bb08596aa7e884065686ee692653e6ad79",
 "js/packs/sf6/characters/akuma.js": "19657bd0be1c8c1132646378a19a991da3a2d12ece2517439726f3cc17256e15",
 "js/packs/sf6/characters/alex.js": "dcdf8e00c414806b4926e27f03e28b3567655ed47a1c49ce05b43573543f99f0",
 "js/packs/sf6/characters/arjun.js": "50d32dcdadd49a19d79828510d4b3ad4fd3bb1e509c3fdaa1ca40dc01f339e65",
 "js/packs/sf6/characters/blanka.js": "a3f53e72d022974debff16fdea0808c051522ddca32d428a0d065ee12be6fe9e",
 "js/packs/sf6/characters/c-viper.js": "98708c08419bc67c7c5e50eda617a5fb1450128d00671f9b933afe852db321f4",
 "js/packs/sf6/characters/cammy.js": "29d940aba4e994fe050550bf5efb360c9ee420f1b41358b89ab07f1a3e70f1a6",
 "js/packs/sf6/characters/chun-li.js": "4411d96e2445e519958835faea71bd8b2db4ad648624b4167df275073069d7c8",
 "js/packs/sf6/characters/dee-jay.js": "2c5267ed5eb4508829f8093f1b3c1b116cf63ab348575b369794b761a8f29aef",
 "js/packs/sf6/characters/dhalsim.js": "400ea25be1f73137273bec9efa1d5082b7d9c88cc4d1320a6d14a8fe72026ff0",
 "js/packs/sf6/characters/e-honda.js": "9e6010f2c8f006ef985fae479581d7d9052d01526c249d59e03034b10a416bf0",
 "js/packs/sf6/characters/ed.js": "3d24ac3699bff67f69feaa62b96a63d6dfad92f42adabd841225cc1baeb220dd",
 "js/packs/sf6/characters/elena.js": "6670d0f5163a81d458f0d906a86a5f5a067fbcaca0ab620a08048b879b027c1d",
 "js/packs/sf6/characters/guile.js": "9bfce636433926e7530fc50469611174285c040fed4ea1265452b1db0fa1ab14",
 "js/packs/sf6/characters/ingrid.js": "9eba53b16e018b8c860185719db4054bce13011ed16e7ddb4071c2050fd52137",
 "js/packs/sf6/characters/jamie.js": "dd47218a23be61542681259711d82b7886c53eb0540311850597f00f23bc5e1d",
 "js/packs/sf6/characters/jp.js": "959e9aa2f6221417ec514b21a5d1cc0e02f5ce5be6aa5858ab7032a2109e1688",
 "js/packs/sf6/characters/juri.js": "4a790a8b7765fb9da2d0725bbe670252dfc13e1e7a4116d3d2a9f9aa4a82e7d3",
 "js/packs/sf6/characters/ken.js": "43bac1a5666ead2e6ccc8a641a6fe5289fc84b968914b74ad8a3a64b5afe9c6e",
 "js/packs/sf6/characters/kimberly.js": "098872a4d02e204e5ee28bff7467ee9cb26f2b6459bfd78ae024f00d6ea5043e",
 "js/packs/sf6/characters/lily.js": "f9cc870c144817172d571e99fed8cd3e5ea2ff962f8bab646751c862d01b6070",
 "js/packs/sf6/characters/luke.js": "0be9819acfb86312af7ebc929cdc6bec6c5a4df2d00032be49cd1b5c2a23f553",
 "js/packs/sf6/characters/m-bison.js": "65ebebaf1074e86d1916cedbb5588d887c9f69944dfa13c56bc8cdc95a745009",
 "js/packs/sf6/characters/mai.js": "796034afc92d4b03f0b574aafea14ff3030ff1f1f9d5511fe4a3be301d2f5548",
 "js/packs/sf6/characters/manon.js": "a9abf8cda6327ad3d080bb7552a4e5eb360915138c651457a0003115d4d052af",
 "js/packs/sf6/characters/marisa.js": "13a84d5076861ce6bff45e06abc60c1da4954b1fff82c225ac97da6e75c8796f",
 "js/packs/sf6/characters/rashid.js": "792efc750793d48e24fde330f73b606de4d76f1f205752123f6f566e6fe1746a",
 "js/packs/sf6/characters/ryu.js": "0d2291e46fc19fdfef3fde8feafbad9aac52856ef7c0d5ed6af9a16a69fb71d8",
 "js/packs/sf6/characters/sagat.js": "0b3afdb892b689c656d5fd02ce424516a07ff4cdcb8ec9d5b7556c5ff3ad1248",
 "js/packs/sf6/characters/terry.js": "2f0f92acea03b87a25100afd5521b086877f140061557f28c2fab3ad7cebb3b9",
 "js/packs/sf6/characters/yasmine.js": "a01a85274de37d44c8bfe7e4a8e7ba407959d427f45b9aabef57bca4c878a064",
 "js/packs/sf6/characters/zangief.js": "f9bc3a67316be74c4f96de7a3f718f77c75df1f17a6db5cca63fe22dd0864b92",
 "js/packs/sf6/game.js": "fa38a61ad9ebbefd2ad994b606a3faacc18b94fd009e20feedbeb98cac36e968",
 "js/packs/tekken8/characters/alisa.js": "a8c0a80b0826a15f9adafbb9c6da592190b26fe0b05902d114416ad8307b0544",
 "js/packs/tekken8/characters/anna.js": "cab519e9954ec58a27f9e1d4b18affd95854f6ec4f09e24c54cbd548d94c96bf",
 "js/packs/tekken8/characters/armor-king.js": "4753ec4ab11b1de0216cedc6c2590f5fae5617d2b23c00eafa69ff694ab3753a",
 "js/packs/tekken8/characters/asuka.js": "0b6052dc7a2d44f012d59b391b1c06b66a45c7b5060b90709179f1fd95ee987e",
 "js/packs/tekken8/characters/azucena.js": "4b433ed11c0b975181a54f7fbe7ecf4e7ae4640645b2a34b82881d5b177fc85c",
 "js/packs/tekken8/characters/bob.js": "3aeada3e9bddaad61f8a91656c5451c24afc793e364d447f27b15a8319a51526",
 "js/packs/tekken8/characters/bryan.js": "02788bfd23e712eec2485338d78f5dea30ea96e6a34a78c6b1cd0b28ffe84a3e",
 "js/packs/tekken8/characters/claudio.js": "6c016f96e9c46e3d752433cab1b16f6ae6bf05ebe67c4a5ace9f3eed6db97ba0",
 "js/packs/tekken8/characters/clive.js": "b4d73f6c9b1e26d4f167bab4e89d3680ef436fcf9a2f3f5598eedf79b1f387d5",
 "js/packs/tekken8/characters/devil-jin.js": "38d2586be8a46a4a350541fd5f560c84def339d2f592a2eaa6530c6b9ae9df41",
 "js/packs/tekken8/characters/dragunov.js": "449be660c3c2869910e3927c6bc68ebba9ac7adc44ac6a562af3cdd748203166",
 "js/packs/tekken8/characters/eddy.js": "a71ec06c00d3d80ed4e82534a83850c7113cbccf4cf13ffde6b9b0a09a9e81e7",
 "js/packs/tekken8/characters/fahkumram.js": "af49c169c2dc190082d03fb36ebd3543e7dcbb90e247641fc6fa10f8b0eb938e",
 "js/packs/tekken8/characters/feng.js": "3f39abc4be4da2cee1bebcbddaa6428cfde87d9109a953725b942fae54140389",
 "js/packs/tekken8/characters/heihachi.js": "aad8555f7dec76e3ef0e0c50966be040b4accbed1553104f3912b06e05c5905c",
 "js/packs/tekken8/characters/hwoarang.js": "cbb09e828c67731550a70ef77d0d0fd5184457ea55fd122a777d5acdd81e8528",
 "js/packs/tekken8/characters/jack-8.js": "697c56a7b2366e6992cb1ec7b225e92dbd04d3babd9e9e52e50917f469fc3c2a",
 "js/packs/tekken8/characters/jin.js": "456fe5202faafe22cca88ab4189bad86cf57e019416724b548dfce7d913cb003",
 "js/packs/tekken8/characters/jun.js": "5cb7ec7731d19ae469834ee34bdbdf2bc46aba563f62758efeec0f81918eb64f",
 "js/packs/tekken8/characters/kazuya.js": "6b89bfcc1838facb8264a67918127d93e8b115f452090eb9180072865bb91151",
 "js/packs/tekken8/characters/king.js": "53535eb437d56470326a110edb0ce1da97ce62129acbb481950131b382334c15",
 "js/packs/tekken8/characters/kuma.js": "8fca914852039196608170950b5deab5f247a2cf257c3386c21c110e1f88a78d",
 "js/packs/tekken8/characters/kunimitsu.js": "ab479f4ed43a127805cf7f4e1b9083a5251332b8043632799b723ded63f243d1",
 "js/packs/tekken8/characters/lars.js": "b243c458570d6b605561e393e6c1fba53baaec4cec630dd848ab06a1916aba55",
 "js/packs/tekken8/characters/law.js": "2acb2b6c104c66a2d14e55180d8f3b1202fe8a75fdcca613a1a445d65234c301",
 "js/packs/tekken8/characters/lee.js": "02d06f6ce318fbbb8d553b5d49f15f7ba355fba5d58377077c13b1df79db6e31",
 "js/packs/tekken8/characters/leo.js": "6c48155e56d75a4ee5e1048ec219efab1e3ea52be222d417b1647da7d4e30233",
 "js/packs/tekken8/characters/leroy.js": "7bab1af0ae1ced424a8b164d2e716d5c88e575f29b85d2f70c584636b6ca6f68",
 "js/packs/tekken8/characters/lidia.js": "7ca8ee8b80ae47fc50388b4a122611b79e2747959c9a850c8db3670fe84483ee",
 "js/packs/tekken8/characters/lili.js": "868ecb79922d4fd8ac9e8373888897addab991fa88478dfc82d93d74d2ddb478",
 "js/packs/tekken8/characters/miary-zo.js": "9ab88fee1c927742d94dc860bdcf9baebbfe6c3dd56fac3ddcd0f5959e8b0747",
 "js/packs/tekken8/characters/nina.js": "4bdbebabefc58440a310b4a7fb25337f44e3823789bcc42e849af81c86abbbf6",
 "js/packs/tekken8/characters/panda.js": "01a6ed32dca343d349450068ae0f61add44e6926490b1d2eb6a37721fab26d28",
 "js/packs/tekken8/characters/paul.js": "748649160f7437b65c2d9514afcb79647ef51dab52b2134617d6bf083ecf193c",
 "js/packs/tekken8/characters/raven.js": "568f8ddfc60b59fe45dbbc85ab9c2721fea6d32ed40f3284e4364fec83d11494",
 "js/packs/tekken8/characters/reina.js": "25c6e7c9ca5b48fd3e54187bd1dffcca23c1c1a9dab346085210d6cea4c6e1e4",
 "js/packs/tekken8/characters/roger-jr.js": "df22d1799ec2cff7240ddee396c1880c81831970ac399c92c5296bfd3819cb45",
 "js/packs/tekken8/characters/shaheen.js": "fc821151af4a2abbfd12177ca166479d88d5c98b88c84a5934722726f5f35b31",
 "js/packs/tekken8/characters/steve.js": "d00e411fd213556ffd5f06679341cdf3732f17c79662ffa95011907f418c7545",
 "js/packs/tekken8/characters/victor.js": "4c1723aa48ae0391c8dad6945a18c5d3fae7fae76e16a37b7c8f6d7c615ba8ba",
 "js/packs/tekken8/characters/xiaoyu.js": "a1ea9c56fdc7482d65814de13fab71b485dcda5491f1a5da535b4c55b2d8fd61",
 "js/packs/tekken8/characters/yoshimitsu.js": "ba54607f379df4bd648177ebfbb9a5da045b5ae34d0bf8f191beee84da4bc070",
 "js/packs/tekken8/characters/zafina.js": "ea4d77367eae44f432bbe919f0972f22d54a32f9320f593a1ec44b2f0a4d52e8",
 "js/packs/tekken8/game.js": "db48da53d97056e8af5e5791a194f63899558ed6faa82560e2414531b839cca2",
 "js/screens/about.js": "1dc04feba9f3d1d4d67726e30800ea412e6204c42996bb5e56e2bd0d8508064d",
 "js/screens/advice.js": "a4ad18817eb00381510bd1db1f5fa71cb5e932c4bacc36ba6b0a782f823abcaa",
 "js/screens/boot.js": "41c1af34a8386876cf476274c4c676841a100f99804abac6dea431ae046af658",
 "js/screens/checking.js": "a902b5a8648098f0b0750e226de220e5672c4b2735a984ef4ec70cb1ec3e8ddb",
 "js/screens/edit.js": "073fc81c31435f0c811e996e84808b03cbab94be6aa9c7a77cb179db8c901c30",
 "js/screens/editor.js": "64fb35224376119c688771a707dcf74110ce9017c10699b8f217da3eb80bcc57",
 "js/screens/matchup.js": "409143f973ab8dfac501aeb158793b2f7dd46290e19456cfcb5bd7d5e046ba3d",
 "js/screens/moves.js": "639f79e15954bddd751527ffd32fca08654ab2294392578efb8d483fa5b41223",
 "js/screens/open.js": "29841d968224b7daaf75429f336483fcd4003c639b9e1290f361b6a1132d1c85",
 "js/screens/packs.js": "07943751ed97ffcf17dd35ebbc697a0753849b3ce4e826ebecf947dc4eabaafe",
 "js/screens/pick.js": "b7d0ba9b0760013745398303eecbdb62723454f4ff24698c956c291f3c6a5e22",
 "js/screens/practice.js": "3dabdffceae2cc9eafdd862ff4c2875cd483b7c427ad29df902db385e038c683",
 "js/screens/render.js": "92a887a519e08741f2687b1d8954382b4a090ca788c5c0274bbd6f77f34475ff",
 "js/screens/rows.js": "51dbecbdd23558d2ac6b14ebac70f9fec47c9a4b48f830d40487dde05a2e36e2",
 "js/screens/settings.js": "eed0c8a395c28efeacd412b3db885b241b43162c209393b7a5883a648293044d",
 "js/screens/start.js": "ebf5987c62a5f7823fc8d26694461bd1e58bebd0acdcd7d81c3cedf57b0f4fdf",
 "js/ui/layout.js": "4cd8423a4ff9f41b50173ca98730018735bbf316f40dc0f5b4f4acec9e386c1c",
 "js/ui/terms.js": "45165df542432c6ede9e75ffbb01435ee5e36ed8a9fc9b42e115e3e228ffe5ab",
 "js/ui/ui.js": "a449f665d4e79f99f4c2a9db05ba1823dbe333e422f2a864e19d68bb663c4233",
 "js/version.js": "0fd9f7fc83988db6c929a3760c6cc86a2dc1aeccf7fae4bf5b88d44921fef295"
};
const CACHE = 'fgc-lab-' + VERSION;
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
// All of one version or none of it: a file that isn't the one released fails the install, and the old copy stays.
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(Object.entries(FILES).map(async ([name, hash]) => {
    const got = await fetch(name, { cache: 'reload' });
    if (!got.ok || hex(await crypto.subtle.digest('SHA-256', await got.clone().arrayBuffer())) !== hash) throw new Error(name);
    await cache.put(name, got);
  }));
})()));
// A new version waits until the app is next opened, so a page is never half old and half new.
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('fgc-lab-') && key !== CACHE) await caches.delete(key);
})()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(event.request.mode === 'navigate' && url.pathname.endsWith('/') ? 'index.html' : event.request, { ignoreSearch: true });
    return kept || fetch(event.request);
  })());
});
