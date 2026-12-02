/* Meses publicados. El proceso automático agrega un elemento nuevo acá cada fin de mes.
   carpeta: '' = archivos en la carpeta de la disciplina (octubre 2026, el primero);
            si no, los datos del mes están en <disciplina>/meses/<id>/ */
window.MESES=[
  {id:'2026-10',nombre:'Octubre',anio:2026,carpeta:'',
   disciplinas:['modelado','dibujo','cine','videojuegos','ia','musica','fotografia','programacion']},
  {id:'2099-01',nombre:'Enero',anio:2099,
   disciplinas:["dibujo", "musica"]}
];
(function(){
  var M=window.MESES, q=new URLSearchParams(location.search).get('mes');
  var mes=M.filter(function(m){return m.id===q})[0]||M[M.length-1];
  window.MES=mes;
  window.MES_NOMBRE=mes.nombre+' '+mes.anio;
  window.mesURL=function(href,id){id=id||mes.id;if(id===M[M.length-1].id)return href;return href+(href.indexOf('?')<0?'?':'&')+'mes='+id};
  /* carga los datos de la disciplina del mes elegido (se llama mientras se arma la página) */
  window.cargarMes=function(files){
    var base=mes.carpeta===''?'':(mes.carpeta||((/modelado\.html/.test(location.pathname)?'modelado/':'')+'meses/'+mes.id+'/'));
    files.forEach(function(f){document.write('<script src="'+base+f+'"><\/script>')});
  };
  /* cambia los textos "Octubre 2026" por el mes elegido y agrega el selector en la portada */
  document.addEventListener('DOMContentLoaded',function(){
    if(mes.nombre!=='Octubre'||mes.anio!==2026){
      var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n;
      while(n=w.nextNode()){if(/Octubre/.test(n.nodeValue)&&!(n.parentNode.closest&&n.parentNode.closest('.months,.mes-switch')))n.nodeValue=n.nodeValue.replace(/Octubre 2026/g,MES_NOMBRE).replace(/Octubre/g,mes.nombre)}
      document.title=document.title.replace(/Octubre/g,mes.nombre);
    }
    document.querySelectorAll('a.tb-home,a.brand').forEach(function(a){a.href=mesURL(a.getAttribute('href'))});
    var m=location.pathname.match(/\/(modelado|dibujo|cine|videojuegos|ia|musica|fotografia|programacion)(\.html|\/)/);
    var bio=document.querySelector('.hero .bio');
    if(m&&bio){
      var ms=M.filter(function(x){return x.disciplinas.indexOf(m[1])>=0});
      var box=document.createElement('div');box.className='mes-switch';
      box.innerHTML='<span>Mes</span>'+ms.map(function(x){return '<a href="'+mesURL('?',x.id).replace(/^\?$/,location.pathname)+'"'+(x.id===mes.id?' aria-current="true"':'')+'>'+x.nombre+' '+x.anio+'</a>'}).join('');
      bio.parentNode.insertBefore(box,bio.nextSibling);
    }
  });
})();
