// Keep signed-in pages and inventory requests on the network.
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate')return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<meta name="viewport" content="width=device-width"><h1>StockPilot</h1><p>Connect to the internet to load your inventory.</p><a href="/">Retry</a>',{headers:{'Content-Type':'text/html'}})));
});
