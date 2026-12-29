"""Renders the coin tray on the report page: one well per case.

A struck coin is a right credit, an empty well is a missing one, a grey slug is credit for money
that never arrived, and a second coin in the well is a payment credited twice over.

  python tray.py --font IbarraRealNova.ttf --out frames --layout wide --film arrive
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy  # first, because it brings the other modules with it
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

args = argparse.ArgumentParser()
args.add_argument("--font", required=True)
args.add_argument("--out", required=True)
args.add_argument("--layout", choices=["wide", "tall"], default="wide")
args.add_argument("--film", choices=["arrive", "repair", "dive-naive", "dive-careful", "heist-naive", "heist-careful", "still-naive", "still-careful"], default="still-naive")
args.add_argument("--samples", type=int, default=128)
args.add_argument("--scale", type=float, default=1)
args.add_argument("--device", choices=["GPU", "CPU"], default="GPU")
args.add_argument("--frames", help="only these, such as 0,40,90")
args = args.parse_args(sys.argv[1:])

FPS = 60
PITCH = 2.5
COIN_HEIGHT = 0.24
WELL_DEPTH = 0.36
TRAY_HEIGHT = 0.8

# Row by row from the back. The issuer payment sits front and centre, because the page opens on it.
WIDE = [
    ["w-address", "m-address", "lookalike-token", "g-address-memo", "no-id"],
    ["large-id", "unknown-id", "failed-transaction", "identical-payments", "wrong-issuer"],
    ["path-payment", "two-customers-one-transaction", "issuer-payment", "one-stroop", "contract-call-to-memo-address"],
]
TALL = [
    ["w-address", "m-address", "lookalike-token"],
    ["large-id", "g-address-memo", "no-id"],
    ["unknown-id", "failed-transaction", "wrong-issuer"],
    ["two-customers-one-transaction", "identical-payments", "one-stroop"],
    ["path-payment", "issuer-payment", "contract-call-to-memo-address"],
]
EMPTY = {"issuer-payment", "two-customers-one-transaction"}
FAKE = {"lookalike-token", "wrong-issuer"}
DOUBLE = {"large-id"}

rows = WIDE if args.layout == "wide" else TALL
columns = len(rows[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, **inputs):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    for key, value in inputs.items():
        shader.inputs[key.replace("_", " ")].default_value = value
    return made, made.node_tree, shader


def add_noise(tree, shader, scale, low, high, bump=0.0, bump_scale=None):
    """Uneven polish, and a fine grain in the surface."""
    nodes, links = tree.nodes, tree.links
    coords = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 6
    spread = nodes.new("ShaderNodeMapRange")
    spread.inputs["From Min"].default_value, spread.inputs["From Max"].default_value = 0.3, 0.7
    spread.inputs["To Min"].default_value, spread.inputs["To Max"].default_value = low, high
    links.new(coords.outputs["Object"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], spread.inputs["Value"])
    links.new(spread.outputs["Result"], shader.inputs["Roughness"])
    if bump:
        grain = nodes.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value = bump_scale
        grain.inputs["Detail"].default_value = 3
        raised = nodes.new("ShaderNodeBump")
        raised.inputs["Strength"].default_value = bump
        raised.inputs["Distance"].default_value = 0.01
        links.new(coords.outputs["Object"], grain.inputs["Vector"])
        links.new(grain.outputs["Fac"], raised.inputs["Height"])
        links.new(raised.outputs["Normal"], shader.inputs["Normal"])


def add_patina(tree, shader, bright, dark, distance=0.05):
    """Darkens the corners a cloth can't reach, so the relief reads."""
    nodes, links = tree.nodes, tree.links
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Distance"].default_value = distance
    occlusion.samples = 8
    mix = nodes.new("ShaderNodeValToRGB")
    mix.color_ramp.elements[0].position, mix.color_ramp.elements[1].position = 0.35, 0.9
    mix.color_ramp.elements[0].color, mix.color_ramp.elements[1].color = (*dark, 1), (*bright, 1)
    links.new(occlusion.outputs["AO"], mix.inputs["Fac"])
    links.new(mix.outputs["Color"], shader.inputs["Base Color"])


gold, tree, shader = material("gold", Metallic=1.0)
add_noise(tree, shader, 2.2, 0.17, 0.33, bump=0.12, bump_scale=60)
add_patina(tree, shader, (0.90, 0.56, 0.20), (0.28, 0.12, 0.03))

lead, tree, shader = material("lead", Metallic=1.0)
add_noise(tree, shader, 3.5, 0.42, 0.66, bump=0.5, bump_scale=16)
add_patina(tree, shader, (0.20, 0.205, 0.21), (0.03, 0.03, 0.032))

metal, tree, shader = material("tray", Base_Color=(0.012, 0.085, 0.052, 1), Metallic=0.85)
add_noise(tree, shader, 0.8, 0.30, 0.40, bump=0.10, bump_scale=140)

felt, tree, shader = material("felt", Base_Color=(0.006, 0.040, 0.024, 1), Roughness=1.0, Sheen_Weight=0.35, Sheen_Roughness=0.4)
shader.inputs["Sheen Tint"].default_value = (0.2, 0.6, 0.4, 1)

floor, tree, shader = material("floor", Base_Color=(0.006, 0.038, 0.024, 1), Roughness=0.7, Specular_IOR_Level=0.35)


def link(name, mesh, *materials):
    made = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(made)
    for each in materials:
        made.data.materials.append(each)
    return made


def apply_modifiers(target):
    mesh = bpy.data.meshes.new_from_object(target.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    target.modifiers.clear()
    target.data = mesh


def lathe(profile, segments, reeds=0):
    """Spins a height profile. Reeds are the ridges milled into a coin's edge."""
    shape = bmesh.new()
    rings = []
    for radius, height, is_edge in profile:
        ring = []
        for step in range(segments):
            angle = 2 * math.pi * step / segments
            cut = 0.012 * (0.5 + 0.5 * math.cos(angle * reeds)) if reeds and is_edge else 0
            ring.append(shape.verts.new(((radius - cut) * math.cos(angle), (radius - cut) * math.sin(angle), height)))
        rings.append(ring)
    for inner, outer in zip(rings, rings[1:]):
        for step in range(segments):
            after = (step + 1) % segments
            shape.faces.new((inner[step], outer[step], outer[after], inner[after]))
    shape.faces.new(rings[0][::-1])
    shape.faces.new(rings[-1])
    shape.normal_update()
    bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
    mesh = bpy.data.meshes.new("lathe")
    shape.to_mesh(mesh)
    shape.free()
    return mesh


font = bpy.data.fonts.load(str(Path(args.font).resolve()))


def letter(character, size, depth):
    curve = bpy.data.curves.new("letter", "FONT")
    curve.body, curve.font, curve.size = character, font, size
    curve.extrude, curve.bevel_depth, curve.bevel_resolution = depth, 0.006, 2
    curve.offset = 0.004
    curve.align_x = "CENTER"
    return link("letter", curve)


def legend(text, radius, middle, size, depth, height, is_upright):
    """Letters set around the coin. The lower line reads left to right too."""
    parts, advances = [], []
    for character in text:
        part = letter(character if character != " " else "n", size, depth)
        bpy.context.view_layer.update()
        advances.append(part.dimensions.x * (0.9 if character == " " else 1) + size * 0.2)
        parts.append((character, part))
    along = -sum(advances) / 2
    direction = -1 if is_upright else 1
    for (character, part), advance in zip(parts, advances):
        angle = middle + direction * (along + advance / 2) / radius
        along += advance
        if character == " ":
            bpy.data.objects.remove(part)
            continue
        baseline = radius if is_upright else radius + size * 0.62
        part.location = (baseline * math.cos(angle), baseline * math.sin(angle), height)
        part.rotation_euler.z = angle - math.pi / 2 if is_upright else angle + math.pi / 2
        yield part


def join(name, parts, finish):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    joined = bmesh.new()
    for part in parts:
        mesh = bpy.data.meshes.new_from_object(part.evaluated_get(depsgraph))
        mesh.transform(part.matrix_world)
        joined.from_mesh(mesh)
        bpy.data.objects.remove(part)
    mesh = bpy.data.meshes.new(name)
    joined.to_mesh(mesh)
    joined.free()
    mesh.materials.clear()
    mesh.materials.append(finish)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(32))
    return mesh


def dome(radius, height, location, scale=(1, 1), segments=16):
    profile = [
        (radius * math.cos(turn), height * math.sin(turn), False)
        for turn in [math.pi / 2 * step / 10 for step in range(10)]
    ] + [(radius * 0.02, height, False)]
    made = link("dome", lathe(profile, segments))
    made.location = location
    made.scale = (*scale, 1)
    return made


def struck_coin(finish, wear=1.0, segments=720, reeds=120):
    top = COIN_HEIGHT
    field = top - 0.055
    profile = [
        (0.94, 0.0, False), (0.985, 0.02, True), (1.0, 0.045, True), (1.0, top - 0.045, True), (0.985, top - 0.012, True),
        (0.965, top, False), (0.915, top, False), (0.895, top - 0.012, False), (0.882, field, False),
        # A shallow dish, the way a die leaves the field.
        (0.6, field - 0.008, False), (0.3, field - 0.012, False), (0.05, field - 0.012, False),
    ]
    parts = [link("blank", lathe(profile, segments, reeds))]
    for step in range(72):
        angle = 2 * math.pi * step / 72
        parts.append(dome(0.017, 0.022 * wear, (0.852 * math.cos(angle), 0.852 * math.sin(angle), field), segments=12))
    depth = 0.012 * wear
    parts += legend("STELLAR TESTNET", 0.685, math.pi / 2, 0.165, depth, field, True)
    parts += legend("NO CASH VALUE", 0.685, -math.pi / 2, 0.165, depth, field, False)

    # A planet with its orbit, over a ring of struck rays.
    for step in range(60):
        angle = 2 * math.pi * step / 60
        length = 0.115 if step % 2 else 0.16
        ray = dome(1, 0.016 * wear, (0, 0, field - 0.01), (length / 2, 0.0085), 12)
        ray.location.x, ray.location.y = 0.50 * math.cos(angle), 0.50 * math.sin(angle)
        ray.rotation_euler.z = angle
        parts.append(ray)
    parts.append(dome(0.235, 0.085 * wear, (0, 0, field - 0.014), segments=96))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.37, minor_radius=0.017, major_segments=160, minor_segments=14)
    orbit = bpy.context.object
    orbit.scale = (1, 0.36, 1.6)
    orbit.rotation_euler.z = math.radians(24)
    orbit.location.z = field + 0.012
    # The planet hides the far side of its orbit.
    shape = bmesh.new()
    shape.from_mesh(orbit.data)
    hidden = [v for v in shape.verts if v.co.y > 0 and math.hypot(v.co.x, v.co.y * 0.36) < 0.24]
    bmesh.ops.delete(shape, geom=hidden, context="VERTS")
    shape.to_mesh(orbit.data)
    shape.free()
    parts.append(orbit)
    bpy.context.view_layer.update()
    return join("coin", parts, finish)


def rounded_block(name, width, depth, height, radius, finish):
    bpy.ops.mesh.primitive_cube_add(size=1)
    block = bpy.context.object
    block.name = name
    block.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    shape = bmesh.new()
    shape.from_mesh(block.data)
    uprights = [e for e in shape.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > height / 2]
    bmesh.ops.bevel(shape, geom=uprights, offset=radius, segments=24, affect="EDGES", profile=0.5)
    shape.to_mesh(block.data)
    shape.free()
    block.data.materials.append(finish)
    return block


def position(row, column):
    return ((column - (columns - 1) / 2) * PITCH, ((len(rows) - 1) / 2 - row) * PITCH)


places = {name: position(r, c) for r, row in enumerate(rows) for c, name in enumerate(row)}

# The tray: one block of anodised metal, milled, with felt in every well.
tray = rounded_block("tray", columns * PITCH + 0.7, len(rows) * PITCH + 0.7, TRAY_HEIGHT, 0.75, metal)
tray.location.z = -TRAY_HEIGHT / 2
cutters = []
for x, y in places.values():
    bpy.ops.mesh.primitive_cylinder_add(vertices=256, radius=1.07, depth=WELL_DEPTH * 2, location=(x, y, 0))
    cutters.append(bpy.context.object)
drills = bpy.data.collections.new("drills")
for cutter in cutters:
    drills.objects.link(cutter)
    cutter.hide_render = True
cut = tray.modifiers.new("cut", "BOOLEAN")
cut.operand_type, cut.collection, cut.solver = "COLLECTION", drills, "EXACT"
chamfer = tray.modifiers.new("chamfer", "BEVEL")
chamfer.width, chamfer.segments, chamfer.limit_method, chamfer.angle_limit = 0.055, 4, "ANGLE", math.radians(50)
bpy.context.view_layer.update()
apply_modifiers(tray)
for cutter in cutters:
    bpy.data.objects.remove(cutter)
tray.data.shade_smooth()
tray.data.set_sharp_from_angle(angle=math.radians(28))
# The big flat top decides the shading at its edges, or it renders creased.
flat = tray.modifiers.new("flat", "WEIGHTED_NORMAL")
flat.mode, flat.weight, flat.keep_sharp = "FACE_AREA", 100, True
for x, y in places.values():
    pad = link("pad", lathe([(1.066, 0.0, False), (1.066, 0.012, False), (0.01, 0.012, False)], 128), felt)
    pad.location = (x, y, -WELL_DEPTH)

bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -TRAY_HEIGHT))
bpy.context.object.data.materials.append(floor)

coin_mesh = struck_coin(gold)
slug_mesh = struck_coin(lead, wear=0.4, reeds=0)
REST = -WELL_DEPTH + 0.012


def put(name, mesh, lift=0.0, aside=(0.0, 0.0)):
    x, y = places[name]
    made = link(name, mesh)
    made.location = (x + aside[0], y + aside[1], REST + lift)
    # Nobody lines up every coin.
    made.rotation_euler = (0, 0, math.radians(random.Random(f"{name} {lift}").gauss(0, 13)))
    return made


def fall(coin, lands_at, height=9.0, seconds=0.42):
    """Drops a coin so it lands at the given second, with one small bounce."""
    rest = coin.location.z
    turn = coin.rotation_euler.z
    chance = random.Random(coin.name)
    tilt = chance.choice([-1, 1]) * chance.uniform(0.2, 0.42)
    hide_between(coin, 0, int((lands_at - seconds) * FPS))
    lands = lands_at * FPS
    coin.location.z = rest + height
    coin.keyframe_insert("location", frame=0)
    for step in range(int(lands - seconds * FPS), int(lands + 0.55 * FPS) + 1):
        t = (step - lands) / FPS
        if t < 0:
            fallen = 1 + t / seconds
            lift, share = height * (1 - fallen**2), 1 - fallen
        else:
            share = 0
            lift = 0.34 * max(0, 4 * (t / 0.26) * (1 - t / 0.26)) if t < 0.26 else 0
        wobble = tilt * (share * 1.6 + 0.10 * math.exp(-9 * max(t, 0)) * math.cos(30 * max(t, 0)) * (t < 0.5))
        coin.location.z = rest + lift + (abs(math.sin(wobble)) if t >= 0 else 0)
        coin.rotation_euler = (wobble, wobble * 0.6, turn - share * 0.9)
        coin.keyframe_insert("location", frame=step)
        coin.keyframe_insert("rotation_euler", frame=step)
    coin.location.z = rest
    coin.rotation_euler = (0, 0, turn)
    coin.keyframe_insert("location", frame=int(lands + 0.55 * FPS) + 1)
    coin.keyframe_insert("rotation_euler", frame=int(lands + 0.55 * FPS) + 1)


def hide_between(thing, first, last):
    for frame, is_hidden in ((first, True), (last, False)):
        thing.hide_render = is_hidden
        thing.keyframe_insert("hide_render", frame=frame)


def curves_of(thing):
    action, slot = thing.animation_data.action, thing.animation_data.action_slot
    return action.layers[0].strips[0].channelbag(slot).fcurves


def lift_out(coin, starts_at, height=10.0, seconds=0.5):
    rest = coin.location.z
    if not coin.animation_data:
        coin.keyframe_insert("location", frame=0)
    for step in range(int(seconds * FPS) + 1):
        t = step / FPS / seconds
        coin.location.z = rest + height * t**2.4
        coin.keyframe_insert("location", frame=int(starts_at * FPS) + step)
    if not coin.animation_data or not any(c.data_path == "hide_render" for c in curves_of(coin)):
        coin.hide_render = False
        coin.keyframe_insert("hide_render", frame=0)
    coin.hide_render = True
    coin.keyframe_insert("hide_render", frame=int((starts_at + seconds) * FPS) + 1)


order = sorted(places, key=lambda name: (places[name][0] - places[name][1] * 0.45, places[name][1]))
is_arriving = args.film == "arrive"
is_repairing = args.film == "repair"
is_careful = args.film in ("still-careful", "dive-careful")
is_heist = args.film.startswith("heist")
if is_heist:
    # The tray stands for the vault. One worthless slug goes in, and Naive Shop pays real coins out for it.
    for index, name in enumerate(name for name in order if name != "issuer-payment"):
        coin = put(name, coin_mesh)
        if args.film == "heist-naive":
            lift_out(coin, 1.7 + index * 0.075, seconds=0.62)
    slug = put("issuer-payment", slug_mesh)
    fall(slug, 0.85)
    if args.film == "heist-careful":
        lift_out(slug, 1.75)
for index, name in enumerate([] if is_heist else order):
    lands_at = 0.75 + index * 0.125
    repaired_at = 0.75 + 0.14 * sorted(EMPTY | FAKE | DOUBLE, key=lambda n: places[n][0]).index(name) if name in EMPTY | FAKE | DOUBLE else 0
    if name not in EMPTY | FAKE or is_careful or is_repairing:
        coin = put(name, coin_mesh)
        if is_arriving:
            fall(coin, lands_at)
        elif is_repairing and name in EMPTY | FAKE:
            fall(coin, repaired_at)
    if is_careful:
        continue
    if name in FAKE:
        slug = put(name, slug_mesh)
        if is_arriving:
            fall(slug, lands_at)
        elif is_repairing:
            lift_out(slug, repaired_at - 0.62)
    if name in DOUBLE:
        extra = put(name, coin_mesh, lift=COIN_HEIGHT + 0.004, aside=(0.17, 0.10))
        if is_arriving:
            fall(extra, lands_at + 0.5)
        elif is_repairing:
            lift_out(extra, repaired_at - 0.3)


def area(name, location, target, size, power, colour):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = "RECTANGLE", *size, power, colour
    made = link_light(name, lamp)
    made.location = location
    made.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return made


def link_light(name, lamp):
    made = bpy.data.objects.new(name, lamp)
    scene.collection.objects.link(made)
    return made


# A tall window behind the tray for the metal to reflect, a warm low sun, and a little fill.
window = area("window", (-3, 17, 9), (0, 1, 0), (16, 5), 1500, (0.90, 1.0, 0.95))
sun = area("sun", (-13, 3, 8), (0, 0, 0), (2.2, 2.2), 2100, (1.0, 0.83, 0.60))
area("fill", (12, -8, 9), (0, 0, 0), (7, 7), 260, (0.75, 1.0, 0.88))

scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.07, 0.05, 1)
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5

LAST = {"arrive": round(4.4 * FPS), "repair": round(2.3 * FPS), "dive-naive": 89, "dive-careful": 89, "heist-naive": round(3.9 * FPS), "heist-careful": round(2.9 * FPS)}.get(args.film, 0)

# Every film starts or ends on the resting view, so the page can cut between them unseen.
SHOTS = {
    "wide": {
        "size": (1920, 1200), "lens": 56,
        "rest": ((0, -20.5, 17.5), (0, 2.6, 0)),
        "low": ((-7.6, -8.2, 2.5), (0.6, -0.6, -0.2)),
        "over": ((-6.0, -17.0, 8.0), (0, 0.4, 0)),
        "well": ((0, -9.6, 9.4), (0, -3.35, -0.2)),
    },
    "tall": {
        "size": (900, 1800), "lens": 62,
        "rest": ((0, -18.8, 28.5), (0, 1.7, 0)),
        "low": ((-5.0, -12.5, 3.2), (0.4, -2.0, -0.2)),
        "over": ((-4.5, -20.0, 14.0), (0, 0.0, 0)),
        "well": ((0, -13.6, 11.0), (0, -6.3, -0.2)),
    },
}
shot = SHOTS[args.layout]
lens = bpy.data.cameras.new("camera")
camera = link("camera", lens)
camera.rotation_mode = "QUATERNION"
scene.camera = camera
size, lens.lens = shot["size"], shot["lens"]
lens.dof.use_dof = True
lens.dof.aperture_fstop = 0.38
issuer = Vector((*places["issuer-payment"], REST))


def aim(where, at, sharp, frame=None):
    camera.location = where
    camera.rotation_quaternion = (at - where).to_track_quat("-Z", "Y")
    lens.dof.focus_distance = (sharp - where).length
    if frame is not None:
        camera.keyframe_insert("location", frame=frame)
        camera.keyframe_insert("rotation_quaternion", frame=frame)
        lens.dof.keyframe_insert("focus_distance", frame=frame)


def smoother(t):
    return t * t * t * (t * (6 * t - 15) + 10)


def bend(a, b, c, t):
    return a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t


rest_eye, rest_at = map(Vector, shot["rest"])
rest_sharp = Vector((0, places["issuer-payment"][1] + 1.2, 0))
if args.film == "arrive":
    low_eye, low_at = map(Vector, shot["low"])
    over_eye, over_at = map(Vector, shot["over"])
    for frame in range(-1, LAST + 2):
        t = min(max(frame / LAST, 0), 1)
        # Already moving on the first frame, and long to settle.
        eased = 1 - (1 - t) ** 3.2
        eased = eased * 0.55 + smoother(t) * 0.45
        at = bend(low_at, over_at, rest_at, eased)
        aim(bend(low_eye, over_eye, rest_eye, eased), at, low_at.lerp(rest_sharp, eased), frame)
        # The lamp crosses the room, so a glint travels over the metal.
        sweep = smoother(min(t / 0.86, 1))
        sun.location = Vector((-15 + 2 * sweep, 13 - 10 * sweep, 4.5 + 3.5 * sweep))
        sun.rotation_euler = (-sun.location).to_track_quat("-Z", "Y").to_euler()
        sun.keyframe_insert("location", frame=frame)
        sun.keyframe_insert("rotation_euler", frame=frame)
        window.data.energy = 1500 * (0.3 + 0.7 * smoother(min(t / 0.55, 1)))
        window.data.keyframe_insert("energy", frame=frame)
elif is_heist:
    start_eye, start_at = Vector((-2.6, -20.5, 16.5)), Vector((0, 0.5, 0))
    end_eye, end_at = Vector((0.6, -17.4, 14.4)), Vector((0, -0.3, 0))
    for frame in range(-1, LAST + 2):
        eased = smoother(min(max(frame / LAST, 0), 1))
        aim(start_eye.lerp(end_eye, eased), start_at.lerp(end_at, eased), rest_sharp, frame)
elif args.film.startswith("dive"):
    well_eye, well_at = map(Vector, shot["well"])
    between = rest_eye.lerp(well_eye, 0.5) + Vector((0, 1.5, 3.0))
    for frame in range(0, LAST + 1):
        eased = smoother(frame / LAST) * 0.6 + frame / LAST * 0.4
        aim(bend(rest_eye, between, well_eye, eased), rest_at.lerp(well_at, smoother(min(eased * 1.15, 1))), rest_sharp.lerp(issuer, eased), frame)
else:
    aim(rest_eye, rest_at, rest_sharp)

render = scene.render
render.engine = "CYCLES"
render.threads_mode, render.threads = "FIXED", 3
render.resolution_x, render.resolution_y = size
render.resolution_percentage = round(args.scale * 100)
render.image_settings.file_format = "PNG"
render.use_motion_blur = is_heist or args.film in ("arrive", "repair")
render.motion_blur_shutter = 0.5
render.use_persistent_data = True
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.denoising_use_gpu = args.device == "GPU"
scene.cycles.max_bounces = 6
scene.cycles.device = args.device
preferences = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA", "METAL"):
    try:
        preferences.compute_device_type = kind
        preferences.get_devices()
        if any(device.type == kind for device in preferences.devices):
            for device in preferences.devices:
                device.use = device.type == kind
            break
    except TypeError:
        continue
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"

out = Path(args.out).resolve()
out.mkdir(parents=True, exist_ok=True)

# Where each well lands in the resting picture, for the buttons laid over it.
if args.film.startswith("still"):
    bpy.context.view_layer.update()
    wells = {}
    for name, (x, y) in places.items():
        left, right, low, high = [world_to_camera_view(scene, camera, Vector((x + dx, y + dy, 0))) for dx, dy in ((-1.07, 0), (1.07, 0), (0, -1.07), (0, 1.07))]
        wells[name] = [round(v * 100, 2) for v in (left.x, 1 - high.y, right.x - left.x, high.y - low.y)]
    (out / f"wells-{args.layout}.json").write_text(json.dumps(wells, indent=1))

wanted = [int(n) for n in args.frames.split(",")] if args.frames else range(LAST + 1)
for frame in wanted:
    picture = out / f"{args.layout}-{args.film}-{frame:03d}.png"
    # Several of these run at once. Whoever makes the claim file renders the frame.
    try:
        picture.with_suffix(".claim").touch(exist_ok=False)
    except FileExistsError:
        continue
    scene.frame_set(frame)
    render.filepath = str(picture)
    bpy.ops.render.render(write_still=True)
