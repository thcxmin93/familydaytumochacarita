(function(){var r=document.documentElement;
try{if(localStorage.getItem('tema')==='dark')r.dataset.theme='dark'}catch(e){}
function set(t,b){if(t==='dark')r.dataset.theme='dark';else delete r.dataset.theme;try{localStorage.setItem('tema',t)}catch(e){}
 if(b)b.setAttribute('aria-label',t==='dark'?'Cambiar a modo claro':'Cambiar a modo oscuro')}
document.addEventListener('DOMContentLoaded',function(){
 try{var m=location.pathname.match(/\/(modelado|dibujo|cine|videojuegos|ia|musica|fotografia|programacion)(\.html|\/)/);var h1=document.querySelector('.hero h1');
 if(m&&h1&&!document.querySelector('.disc-icon')){var ic=document.createElement('img');ic.className='disc-icon';ic.alt='';ic.src=(m[2]==='/'?'../':'')+'icons/'+m[1]+'.svg';h1.parentNode.insertBefore(ic,h1)}}catch(e){}
 var bar=document.querySelector('.topbar');if(!bar)return;
 var b=document.createElement('button');b.type='button';b.className='theme-dot';b.title='Modo claro / oscuro';
 var home=bar.querySelector('.tb-home');var box=document.createElement('span');box.className='tb-tools';
 if(home){home.parentNode.insertBefore(box,home);box.appendChild(b);box.appendChild(home)}else bar.appendChild(b);
 set(r.dataset.theme==='dark'?'dark':'light',b);
 b.addEventListener('click',function(){set(r.dataset.theme==='dark'?'light':'dark',b)});});})();
