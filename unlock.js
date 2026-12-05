'use strict';
// Only this small launcher and authenticated ciphertext are published to Pages.
(async () => {
  const status = document.querySelector('#status');
  const enter = document.querySelector('#enter');
  const params = new URLSearchParams(location.hash.slice(1));
  const supplied = params.get('unlock');
  const retry=document.querySelector('#retry');
  retry.onclick=()=>location.reload();
  const forgetFragment=()=>history.replaceState(null,'',location.pathname+location.search);
  const storageLabel = 'v41';
  const revisions = {"reader": "d09c1c9f23cc87cd", "si": "2b791423eab68806", "text": "0b59aafb6610c2b6", "asset-01": "7173eea512c0ba81", "asset-02": "0fb5de87195c12e7", "asset-03": "c12715cf2c4cfb0e", "asset-04": "1032bb15c9df7a9b", "asset-05": "6c9d4be68477b4b5", "asset-06": "ec8631b88d5b75c7", "asset-07": "8504fdb953e764de", "asset-08": "fdc8f39c822656db", "asset-09": "cf7b636b3f7577f6", "asset-10": "4834b3912f262683", "asset-11": "876abd364279eb9e", "asset-12": "b0c6dc672040f4d1", "asset-13": "ef746a40ba428ae3", "asset-14": "fe1fc248164e606c", "asset-15": "392f6cd29a8c0935", "asset-16": "1791244c3183ea23", "asset-17": "6b539285c2768963", "asset-18": "efc26aa24d3ef705", "asset-19": "57b414a288dd86d9", "asset-20": "361747c4f1386746", "asset-21": "3704baf77e1c71ae", "asset-22": "a0a0588b8caa7264", "asset-23": "3064aefac0ca36f9", "asset-24": "ad7b431a656f2d5e", "asset-25": "30304ca2abd1b6a8", "asset-26": "64e769dcc8090706", "asset-27": "2e214b9b72af6585", "asset-28": "8f812c5cebfc9403", "asset-29": "1c46329b41c03c46"};
  function keyStore() {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open('mpb-reader-private-access',1);
      request.onupgradeneeded = () => request.result.createObjectStore('keys');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }
  async function storeKey(key) {
    const db = await keyStore();
    try {
      return await new Promise((resolve,reject) => {
        const tx = db.transaction('keys',key ? 'readwrite' : 'readonly');
        const store = tx.objectStore('keys');
        const request = key ? store.put(key,storageLabel) : store.get(storageLabel);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  async function decrypt(name,key) {
    const suffix=name+'.bin?v='+revisions[name];
    const controller=new AbortController();
    async function retrieve(url){
      const response=await fetch(url,{credentials:'omit',cache:'force-cache',referrerPolicy:'no-referrer',signal:controller.signal});
      if(!response.ok)throw Error('下载失败');
      const bytes=new Uint8Array(await response.arrayBuffer());
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      const version=Array.from(digest.slice(0,8),b=>b.toString(16).padStart(2,'0')).join('');
      if(version!==revisions[name])throw Error('文件版本不符');
      return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode('mpb-reader-v41:'+name)},key,bytes.subarray(12));
    }
    let wake;
    const delay=new Promise(resolve=>{wake=resolve;});
    const timer=setTimeout(wake,3500);
    const deadline=setTimeout(()=>controller.abort(),120000);
    const primary=retrieve(new URL('./'+suffix,location.href)).catch(err=>{wake();throw err;});
    const alternate=delay.then(()=>retrieve('https://raw.githubusercontent.com/Meauzeek/mpb-reader/main/'+suffix));
    try{return await Promise.any([primary,alternate]);}
    finally{clearTimeout(timer);clearTimeout(deadline);controller.abort();}
  }
  try {
    let key;
    if (supplied !== null) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(supplied)) throw Error('无效的入口');
      const raw = Uint8Array.from(atob(supplied.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
      key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    } else { key = await storeKey(null).catch(()=>null); }
    if (!key) {
      status.textContent='此浏览器还没有解锁记录。请用有权限的 GitHub 账号（如 Meauzeek）打开私有入口，再点里面的审阅链接。看到 404 时，请先检查登录账号。';
      enter.hidden=false;
      return;
    }
    const light=typeof DecompressionStream==='function';
    status.textContent='正在下载并解锁正文…';
    retry.hidden=false;
    const raw=await decrypt(light?'text':'reader',key);
    const html=light?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw;
    if (supplied){
      await storeKey(key).catch(()=>{});
      forgetFragment();
    }
    const images=new Map();
    function loadImage(element,[name,mime]){
      element.setAttribute('aria-busy','true');
      if(!images.has(name)){
        images.set(name,decrypt(name,key).then(data=>URL.createObjectURL(new Blob([data],{type:mime}))).catch(err=>{images.delete(name);throw err;}));
      }
      images.get(name).then(url=>{element.src=url;}).catch(()=>{element.alt='图片下载中断，点图重试';}).finally(()=>element.removeAttribute('aria-busy'));
    }
    let supplement;
    function openSupplement(page){
      const tab=window.open('about:blank','_blank');
      if(!tab)return;
      tab.opener=null;
      tab.document.title='补充材料';
      tab.document.body.textContent='正在打开补充材料…';
      if(!supplement)supplement=decrypt('si',key).then(pdf=>URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}))).catch(err=>{supplement=null;throw err;});
      supplement.then(url=>{if(!tab.closed)tab.location.replace(url+'#page='+page);}).catch(()=>{if(!tab.closed)tab.document.body.textContent='补充材料下载未完成，请返回审阅页重试。';});
    }
    const content = new TextDecoder().decode(html).replace("const src='@@PRIVATE_SI@@';window.open(src+'#page='+pg,'_blank','noopener');","window.openPrivateSupplement(pg);");
    if(content.includes('@@PRIVATE_SI@@'))throw Error('补充材料入口异常');
    document.open();
    window.loadReaderImage=loadImage;
    window.openPrivateSupplement=openSupplement;
    document.write(content); document.close();
  } catch {
    status.textContent='未能打开审阅包。请检查网络，或从私有入口重新进入。';
    enter.hidden=false;
    retry.hidden=false;
  }
})();
