"""Arma los datos de un mes nuevo del portfolio a partir de lo que exportó el botón de TUMO 360.

uso: python3 herramientas/procesar_mes.py <carpeta_crudo_del_mes> <carpeta_del_sitio>

<carpeta_crudo_del_mes> tiene inventario.json y parte-000.bin, parte-001.bin, ...
Escribe, para cada disciplina, <disciplina>/meses/<mes>/ (modelado: modelado/meses/<mes>/)
con data_<disciplina>.js y los archivos ya achicados, y agrega el mes a meses.js.
Deja un resumen en resumen.md (lo muestra GitHub al terminar).
"""
import sys, os, json, re, hashlib, unicodedata, subprocess, shutil, base64, tempfile
from PIL import Image, ImageOps

CRUDO, SITE = sys.argv[1], sys.argv[2]
inv = json.load(open(os.path.join(CRUDO, 'inventario.json')))
MES = inv['mes']
NOMBRE = inv['nombre'].capitalize()
ANIO = inv['anio']

# ---------- archivos: se leen del paquete por posición ----------
partes = sorted(f for f in os.listdir(CRUDO) if f.startswith('parte-'))
PB = inv['parte_bytes']
def leer(off, size):
    out = bytearray()
    while size > 0:
        n, o = divmod(off, PB)
        with open(os.path.join(CRUDO, partes[n]), 'rb') as fh:
            fh.seek(o); chunk = fh.read(min(size, PB - o))
        out += chunk; off += len(chunk); size -= len(chunk)
        if not chunk: break
    return bytes(out)

TMP = tempfile.mkdtemp()
def a_disco(f):
    ext = os.path.splitext(f['name'])[1].lower() or ''
    p = os.path.join(TMP, f['id'] + ext)
    if 'path' in f: return f['path']   # archivo suelto ya armado en disco
    if not os.path.exists(p):
        if 'zip' in f:   # archivo que sigue dentro del zip bajado de TUMO 360
            import zipfile
            with zipfile.ZipFile(f['zip']) as zf, zf.open(f['member']) as src, open(p, 'wb') as dst:
                shutil.copyfileobj(src, dst, 8 << 20)
        else:
            open(p, 'wb').write(leer(f['offset'], f['size']))
    return p

# ---------- utilidades ----------
SLOT = {'Mon 08:30':('Lunes 08:30','mañana'),'Mon 10:30':('Lunes 10:30','mañana'),'Tue 08:30':('Martes','mañana'),
        'Wed 08:30':('Miércoles','mañana'),'Mon 16:00':('Lunes 16:00','tarde'),'Mon 18:00':('Lunes 18:00','tarde'),
        'Tue 16:00':('Martes 16:00','tarde'),'Tue 18:00':('Martes 18:00','tarde')}
DIAS = {'Mon':'Lunes','Tue':'Martes','Wed':'Miércoles','Thu':'Jueves','Fri':'Viernes','Sat':'Sábado','Sun':'Domingo'}
def grupo(slots):
    # el horario del grupo es el primer día de la semana (Martes y Jueves -> Martes)
    orden = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    first = sorted((slots or '').split('/'), key=lambda x: (orden.index(x[:3]) if x[:3] in orden else 9, x))[0]
    if first in SLOT: return SLOT[first]
    d, _, h = first.partition(' ')
    return (DIAS.get(d, d) + ' ' + h).strip(), ('tarde' if h >= '13:00' else 'mañana')

def slug(s):
    s = unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-') or 'sin-nombre'
def title_name(n):
    small = {'de','del','la','las','los','y','da','di'}
    return ' '.join(w if w.lower() in small and i else (w[:1].upper() + w[1:].lower()) for i, w in enumerate(n.split()))
def sin_ext(fn): return re.sub(r'\.[^.]+$', '', fn)

def img(src, dst, maxw, q):
    if src.lower().endswith('.psd'):
        # Photoshop: se usa la imagen ya combinada; si Pillow no puede, se prueba con ImageMagick
        try: Image.open(src).load()
        except Exception:
            plano = src + '.png'
            subprocess.run(['convert', src + '[0]', plano], capture_output=True)
            if os.path.exists(plano): src = plano
    im = ImageOps.exif_transpose(Image.open(src))
    if im.mode not in ('RGB', 'L'):
        bg = Image.new('RGB', im.size, 'white')
        im = im.convert('RGBA'); bg.paste(im, mask=im.split()[-1]); im = bg
    im.thumbnail((maxw, maxw), Image.LANCZOS)
    im.convert('RGB').save(dst, 'JPEG', quality=q, optimize=True, progressive=True)
    return im

def ff(*args):
    return subprocess.run(['ffmpeg', '-v', 'error', '-y', *args]).returncode == 0

def video(src, dst, poster=None, audio=True):
    if os.environ.get('SEGUIR') == '1' and os.path.exists(dst) and os.path.getsize(dst) > 0 and (not poster or os.path.exists(poster)):
        return True   # ya comprimido en una corrida anterior
    ok = ff('-i', src, '-vf', "scale='min(1280,iw)':-2,fps=30", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '29',
            '-pix_fmt', 'yuv420p', *(['-c:a', 'aac', '-b:a', '96k'] if audio else ['-an']), '-movflags', '+faststart', dst)
    if ok and poster:
        if not ff('-ss', '1.5', '-i', dst, '-frames:v', '1', '-vf', "scale='min(960,iw)':-2", '-q:v', '4', poster):
            ff('-i', dst, '-frames:v', '1', '-vf', "scale='min(960,iw)':-2", '-q:v', '4', poster)
    return ok

IMG = ('jpg','jpeg','png','webp','gif','bmp','tif','tiff','heic','psd')
VID = ('mp4','mov','m4v','webm','avi','mkv')
AUD = ('mp3','wav','m4a','aac','ogg','flac','aif','aiff')
COD = ('js','html','css','py','txt')
M3D = ('glb','gltf','obj','fbx')

resumen, disciplinas = [], []
por_disc = {}
for e in inv['eventos']:
    por_disc.setdefault(e['k'], []).append(e)

for KEY, eventos in por_disc.items():
    pagina = '' if KEY == 'modelado' else KEY + '/'
    base_fs = os.path.join(SITE, (KEY + '/') if KEY != 'modelado' else 'modelado/', 'meses', MES)
    pref = ('modelado/' if KEY == 'modelado' else '') + f'meses/{MES}/'
    if os.environ.get('SEGUIR') != '1': shutil.rmtree(base_fs, ignore_errors=True)
    os.makedirs(base_fs, exist_ok=True)
    alumnos, salteados, sin_archivos = [], 0, 0
    vistos_video = {}; dur_vista = {}
    for e in eventos:
        g, turno = grupo(e['slots'])
        for u in e['users']:
            if u['status'] != 'completed':
                if u['files']: salteados += 1
                continue
            sid = slug(u['name']); nombre = title_name(u['name'])
            carpeta = os.path.join(base_fs, KEY, sid); rel0 = f'{pref}{KEY}/{sid}/'
            items, renders, modelo, play, vistos, primer_video = [], [], None, None, set(), None
            h_dur = None
            for f in u['files']:
                if f.get('type') == 'link' or f.get('url'):
                    if 'itch.io' in f.get('url', ''): play = f['url']
                    continue
                if 'offset' not in f and 'zip' not in f and 'path' not in f: continue
                p = a_disco(f)
                h = hashlib.md5(open(p, 'rb').read()).hexdigest()
                if h in vistos:
                    if f.get('zip'): os.remove(p)
                    continue
                vistos.add(h)
                ext = f['name'].lower().rsplit('.', 1)[-1] if '.' in f['name'] else ''
                os.makedirs(carpeta, exist_ok=True)
                if ext == 'pdf':
                    # los PDF (por ejemplo las láminas de Dibujo) se muestran como imágenes, una por página
                    pre = os.path.join(TMP, f['id'] + '_pag')
                    subprocess.run(['pdftoppm', '-r', '120', '-jpeg', '-l', '8', p, pre], capture_output=True)
                    paginas = sorted(x for x in os.listdir(TMP) if x.startswith(f['id'] + '_pag'))
                    for pg in paginas:
                        pp = os.path.join(TMP, pg); n = len(items) + len(renders) + 1
                        if KEY == 'modelado':
                            img(pp, os.path.join(carpeta, f'{n:02d}.jpg'), 1600, 84); renders.append(rel0 + f'{n:02d}.jpg')
                        else:
                            img(pp, os.path.join(carpeta, f'{n:02d}.jpg'), 1800, 82); img(pp, os.path.join(carpeta, f'{n:02d}_t.jpg'), 640, 80)
                            items.append({'k': 'img', 'src': rel0 + f'{n:02d}.jpg', 'thumb': rel0 + f'{n:02d}_t.jpg'})
                    continue
                n = len(items) + len(renders) + 1
                try:
                    if KEY == 'modelado':
                        if ext in IMG and len(renders) < 8:
                            img(p, os.path.join(carpeta, f'{n:02d}.jpg'), 1600, 84); renders.append(rel0 + f'{n:02d}.jpg')
                        elif ext in M3D and not modelo and shutil.which('blender'):
                            glb = os.path.join(TMP, sid + '.glb')
                            r = subprocess.run(['blender', '-b', '--factory-startup', '-P', os.path.join(os.path.dirname(__file__), 'a_glb.py'), '--', p, glb], capture_output=True)
                            if os.path.exists(glb):
                                os.makedirs(os.path.join(base_fs, 'models'), exist_ok=True)
                                b64 = base64.b64encode(open(glb, 'rb').read()).decode()
                                open(os.path.join(base_fs, 'models', sid + '.js'), 'w').write(f'window.__glb&&window.__glb({json.dumps(sid)},"{b64}");')
                                modelo = pref + 'models/' + sid + '.js'
                        continue
                    if ext in AUD and KEY == 'musica':
                        if ff('-i', p, '-vn', '-ac', '2', '-ar', '44100', '-b:a', '128k', os.path.join(carpeta, f'{n:02d}.mp3')):
                            items.append({'k': 'audio', 'src': rel0 + f'{n:02d}.mp3', 't': sin_ext(f['name'])})
                    elif ext in VID:
                        if KEY == 'cine' and h in vistos_video:   # mismo corto de un grupo: se suma el nombre
                            vistos_video[h]['_nombres'].append(nombre); items = None; break
                        if KEY == 'cine':
                            # misma duración en el mismo horario = el mismo corto (otra copia): no se vuelve a comprimir
                            try:
                                d0 = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p],
                                                          capture_output=True, text=True).stdout.strip())
                            except Exception: d0 = None
                            igual = next((v for (gg, dd), v in dur_vista.items() if gg == g and d0 and abs(dd - d0) < 1.0), None)
                            if igual:
                                igual['_nombres'].append(nombre); items = None
                                if f.get('zip'): os.remove(p)
                                break
                        if KEY == 'cine': h_dur = d0
                        if video(p, os.path.join(carpeta, f'{n:02d}.mp4'), os.path.join(carpeta, f'{n:02d}.jpg'), audio=KEY != 'programacion'):
                            it = {'k': 'video', 'src': rel0 + f'{n:02d}.mp4', 't': sin_ext(f['name'])}
                            if os.path.exists(os.path.join(carpeta, f'{n:02d}.jpg')): it['poster'] = rel0 + f'{n:02d}.jpg'
                            items.append(it)
                            if KEY == 'cine': primer_video = primer_video or h
                    elif ext == 'gif' and KEY == 'programacion':
                        if ff('-i', p, '-movflags', '+faststart', '-pix_fmt', 'yuv420p', '-vf', "scale='min(960,iw)':-2:flags=neighbor,pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white",
                              '-c:v', 'libx264', '-crf', '26', '-preset', 'veryfast', '-an', os.path.join(carpeta, f'{n:02d}.mp4')):
                            ff('-sseof', '-0.2', '-i', os.path.join(carpeta, f'{n:02d}.mp4'), '-frames:v', '1', '-update', '1', '-q:v', '3', os.path.join(carpeta, f'{n:02d}_t.jpg'))
                            items.insert(0, {'k': 'loop', 'src': rel0 + f'{n:02d}.mp4', 'thumb': rel0 + f'{n:02d}_t.jpg', 't': 'animación'})
                    elif ext in COD and KEY == 'programacion':
                        items.append({'k': 'code', 't': f['name'], 'code': open(p, encoding='utf-8', errors='replace').read()[:20000]})
                    elif ext in IMG and KEY not in ('musica', 'videojuegos'):
                        if KEY == 'fotografia' and len(items) >= 12: continue
                        img(p, os.path.join(carpeta, f'{n:02d}.jpg'), 1400 if KEY == 'fotografia' else 1800, 82)
                        img(p, os.path.join(carpeta, f'{n:02d}_t.jpg'), 640, 80)
                        items.append({'k': 'img', 'src': rel0 + f'{n:02d}.jpg', 'thumb': rel0 + f'{n:02d}_t.jpg'})
                except Exception as err:
                    print('no se pudo procesar', u['name'], f['name'], err)
                if f.get('zip') and os.path.exists(p): os.remove(p)
            if items is None: continue
            if KEY == 'modelado':
                if not renders: sin_archivos += 1; continue
                a = {'id': sid, 'name': nombre, 'group': g, 'turno': turno, 'renders': renders, 'approx': False}
                if modelo: a['model'] = modelo
                try:
                    im = Image.open(os.path.join(SITE, renders[0])).convert('RGB').resize((1, 2))
                    a['bg'] = ['#%02x%02x%02x' % im.getpixel((0, 0)), '#%02x%02x%02x' % im.getpixel((0, 1))]
                except Exception: a['bg'] = ['#e9e9e6', '#bcbcb5']
                alumnos.append(a); continue
            if not items and not play: sin_archivos += 1; continue
            a = {'id': sid, 'name': nombre, 'group': g, 'turno': turno, 'items': items}
            if play: a['play'] = play
            th = [x for x in items if x.get('thumb')]; po = [x for x in items if x.get('poster')]
            if th:
                a['cover'] = th[0]['thumb']
                if len(th) > 1: a['cover2'] = th[1]['thumb']
            elif po: a['cover'] = po[0]['poster']
            alumnos.append(a)
            if KEY == 'cine' and primer_video:
                a['_nombres'] = [nombre]; vistos_video[primer_video] = a
                if h_dur: dur_vista[(g, h_dur)] = a
    # ids únicos
    cnt = {}
    for a in alumnos:
        if a['id'] in cnt: cnt[a['id']] += 1; a['id'] += f"-{cnt[a['id']]}"
        else: cnt[a['id']] = 1
    if KEY == 'cine':
        # En Cine hay un corto por grupo. Si varios chicos del mismo horario subieron el mismo corto
        # (aunque sea otra copia del archivo), queda una sola tarjeta con todos los nombres.
        def dur(a):
            try:
                v = a['items'][0]['src']
                out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0',
                                      os.path.join(SITE, (KEY + '/') + v)], capture_output=True, text=True).stdout
                return float(out.strip())
            except Exception: return None
        unidos = []
        for a in alumnos:
            d = dur(a) if a.get('items') else None
            par = next((b for b in unidos if d and b['_dur'] and b['group'] == a['group'] and abs(b['_dur'] - d) < 1.0), None)
            if par:
                par['_nombres'] += a.get('_nombres', [a['name']])
                shutil.rmtree(os.path.join(base_fs, KEY, a['id']), ignore_errors=True)
            else:
                a['_dur'] = d; a.setdefault('_nombres', [a['name']]); unidos.append(a)
        alumnos = unidos
    for a in alumnos:   # cortos hechos en grupo: un solo trabajo con todos los nombres
        a.pop('_dur', None)
        ns = a.pop('_nombres', None)
        if ns and len(ns) > 1: a['name'] = ', '.join(ns[:-1]) + ' y ' + ns[-1]
    datafile = 'data.js' if KEY == 'modelado' else f'data_{KEY}.js'
    if alumnos:
        open(os.path.join(base_fs, datafile), 'w').write('window.ALUMNOS=' + json.dumps(alumnos, ensure_ascii=False) + ';')
        if KEY in ('dibujo', 'fotografia'):
            open(os.path.join(base_fs, 'covers.js'), 'w').write('window.COVERS={};')
        disciplinas.append(KEY)
    else:
        shutil.rmtree(base_fs, ignore_errors=True)
    resumen.append(f'| {KEY} | {len(alumnos)} | {salteados} | {sin_archivos} |')

# ---------- meses.js ----------
# el mes lleva todas las disciplinas que ya tienen datos (las exportadas antes también)
orden = ['modelado','dibujo','cine','videojuegos','ia','musica','fotografia','programacion']
def tiene(k):
    d = os.path.join(SITE, 'modelado' if k == 'modelado' else k, 'meses', MES)
    return os.path.exists(os.path.join(d, 'data.js' if k == 'modelado' else f'data_{k}.js'))
disciplinas = [k for k in orden if tiene(k)]
mj = os.path.join(SITE, 'meses.js')
s = open(mj, encoding='utf-8').read()
nuevo = f"  {{id:'{MES}',nombre:'{NOMBRE}',anio:{ANIO},\n   disciplinas:{json.dumps(disciplinas)}}}"
ini = s.index('window.MESES=['); fin = s.index('\n];', ini)
lista = s[ini + len('window.MESES=['):fin].strip().rstrip(',')
items = [x.strip().rstrip(',') for x in re.split(r'\n(?=  \{id:)', '\n' + lista) if x.strip()]
items = [x for x in items if f"id:'{MES}'" not in x] + [nuevo.strip()]
items.sort(key=lambda x: re.search(r"id:'([\d-]+)'", x).group(1))
s = s[:ini] + 'window.MESES=[\n  ' + ',\n  '.join(items) + s[fin:]
open(mj, 'w', encoding='utf-8').write(s)

open(os.path.join(SITE, 'resumen.md'), 'w').write(
    f'## {NOMBRE} {ANIO}\n\n| Disciplina | Chicos con trabajo | Salteados (no están como "Completed") | Completed sin archivos que sirvan |\n|---|---|---|---|\n'
    + '\n'.join(resumen) + '\n')
shutil.rmtree(TMP, ignore_errors=True)
print(open(os.path.join(SITE, 'resumen.md')).read())
