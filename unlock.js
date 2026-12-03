'use strict';
// Only this small launcher and authenticated ciphertext are published to Pages.
(async () => {
  const status = document.querySelector('#status');
  const enter = document.querySelector('#enter');
  const params = new URLSearchParams(location.hash.slice(1));
  const supplied = params.get('unlock');
  if (supplied !== null) history.replaceState(null,'',location.pathname+location.search);
  const storageLabel = 'v41';
  const revisions = {"reader": "d09c1c9f23cc87cd", "si": "2b791423eab68806"};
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
    const timer=setTimeout(wake,10000);
    const primary=retrieve(new URL('./'+suffix,location.href)).catch(err=>{wake();throw err;});
    const alternate=delay.then(()=>retrieve('https://raw.githubusercontent.com/Meauzeek/mpb-reader/main/'+suffix));
    try{return await Promise.any([primary,alternate]);}
    finally{clearTimeout(timer);controller.abort();}
  }
  try {
    let key;
    if (supplied !== null) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(supplied)) throw Error('无效的入口');
      const raw = Uint8Array.from(atob(supplied.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
      key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    } else { key = await storeKey(null).catch(()=>null); }
    if (!key) {
      status.textContent='首次使用，请登录存放稿件入口的 GitHub 账号。';
      enter.hidden=false;
      return;
    }
    const [html,pdf] = await Promise.all([decrypt('reader',key),decrypt('si',key)]);
    if (supplied) await storeKey(key).catch(()=>{});
    const pdfUrl = URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
    const content = new TextDecoder().decode(html).replace('@@PRIVATE_SI@@',pdfUrl);
    document.open(); document.write(content); document.close();
  } catch {
    status.textContent='未能打开审阅包。请检查网络，或从私有入口重新进入。';
    enter.hidden=false;
  }
})();
