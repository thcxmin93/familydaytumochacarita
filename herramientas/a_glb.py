# Blender: convierte un modelo (obj, fbx, glb, gltf) a GLB para el visor de Modelado.
import bpy, sys
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
e = src.lower().rsplit('.', 1)[-1]
if e == 'obj': bpy.ops.wm.obj_import(filepath=src)
elif e == 'fbx': bpy.ops.import_scene.fbx(filepath=src)
else: bpy.ops.import_scene.gltf(filepath=src)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_apply=True)
