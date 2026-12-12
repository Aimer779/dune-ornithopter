"""Paint, anodized metals, lenses and indicator lamps. No external textures."""

import bpy


def nodes(m):
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()

    def n(t, x, y, **values):
        o = nt.nodes.new("ShaderNode" + t)
        o.location = (x, y)
        for k, v in values.items():
            o.inputs[k.replace("_", " ")].default_value = v
        return o

    def L(a, b, i=0, j=0):
        nt.links.new(a.outputs[i], b.inputs[j])

    return n, L, n("OutputMaterial", 850, 100)


def surface(name, base, metal=0.55, rough=0.4, weather=0, grain=1, light=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*base, 1)
    n, L, out = nodes(m)
    shader = n("BsdfPrincipled", 500, 120, Base_Color=(*base, 1), Metallic=metal, Roughness=rough)
    L(shader, out)
    if light:
        shader.inputs["Emission Color"].default_value = (*base, 1)
        shader.inputs["Emission Strength"].default_value = light
    if not weather:
        return m

    def mask(noise, lo, hi, c1, c2, x, y):
        ramp = n("ValToRGB", x, y)
        e1, e2 = ramp.color_ramp.elements
        e1.position = lo
        e2.position = hi
        e1.color = (*c1, 1)
        e2.color = (*c2, 1)
        L(noise, ramp)
        return ramp

    co = n("TexCoord", -1310, 100)

    def noise(x, y, s, d, roughness):
        j = n("TexNoise", x, y, Scale=s, Detail=d, Roughness=roughness)
        L(co, j, "Object", "Vector")
        return j

    oxide = noise(-1060, 350, 2.5 * grain, 5, 0.71)
    grainmap = noise(-1060, -60, 65 * grain, 2, 0.57)
    patch = mask(
        oxide,
        0.29,
        0.71,
        tuple(z * (1 - weather * 0.338) for z in base),
        tuple(z * (1 + weather * 0.366) + weather * 0.003 for z in base),
        -795,
        430,
    )
    roughmap = mask(
        oxide,
        0.32,
        0.7,
        [max(0.06, rough - 0.12 * min(1, weather * 2))] * 3,
        [rough + 0.13 * min(1, weather * 2)] * 3,
        -470,
        -20,
    )
    L(roughmap, shader, 0, "Roughness")
    flecks = mask(grainmap, 0.27, 0.69, (0.31, 0.29, 0.27), (0.79, 0.76, 0.69), -795, 95)
    mult = n("MixRGB", -136, 360)
    mult.blend_type = "OVERLAY"
    mult.inputs[0].default_value = 0.621 * weather
    L(patch, mult, 0, 1)
    L(flecks, mult, 0, 2)
    L(mult, shader, 0, "Base Color")
    bump = n("Bump", 160, -170, Strength=0.31 * weather, Distance=0.00146 / grain)
    L(grainmap, bump, 0, "Height")
    L(bump, shader, 0, "Normal")
    return m


def glass():
    m = bpy.data.materials.new("10 | Polarised aluminosilicate")
    m.diffuse_color = (0.08, 0.18, 0.22, 0.38)
    n, L, out = nodes(m)
    clear = n("BsdfTransparent", -120, 240, Color=(0.66, 0.78, 0.78, 1))
    reflective = n(
        "BsdfPrincipled",
        -120,
        -35,
        Base_Color=(0.022, 0.047, 0.064, 1),
        Metallic=0.56,
        Roughness=0.088,
        Coat_Weight=0.62,
        Coat_Roughness=0.052,
    )
    fres = n("Fresnel", -680, 430, IOR=1.48)
    add = n("Math", -420, 430)
    add.operation = "MULTIPLY_ADD"
    add.inputs[1].default_value = 0.72
    add.inputs[2].default_value = 0.26
    L(fres, add)
    mix = n("MixShader", 390, 210)
    L(add, mix)
    L(clear, mix, 0, 1)
    L(reflective, mix, 0, 2)
    L(mix, out)
    m.surface_render_method = "BLENDED"
    return m


paint = surface("01 | Basalt and sand • flight skin", (0.073, 0.071, 0.063), 0.65, 0.422, 1)
haze = surface("02 | Weathered warm titanium", (0.133, 0.121, 0.094), 0.73, 0.392, 0.82)
armor = surface("03 | Dark ceramic cheeks", (0.068, 0.067, 0.061), 0.54, 0.45, 1)
black = surface("04 | Manganese phosphate", (0.022, 0.025, 0.027), 0.62, 0.43, 0.4)
gap = surface("05 | Recesses", (0.004, 0.005, 0.006), 0.15, 0.61)
steel = surface("06 | Brushed steel", (0.246, 0.244, 0.228), 0.88, 0.28, 0.45)
alloy = surface("07 | Nickel rims", (0.42, 0.394, 0.348), 0.90, 0.24)
brass = surface("08 | Worn bronze", (0.39, 0.208, 0.068), 0.83, 0.32, 0.48)
copper = surface("09 | Hydraulic lines", (0.20, 0.064, 0.026), 0.67, 0.37)
canopy = glass()
ivory = surface("11 | House Atreides • inlay", (0.62, 0.576, 0.458), 0.43, 0.41, 0.74)
blade = surface("12 | Foil composite", (0.083, 0.085, 0.081), 0.63, 0.36, 0.73)
rib = surface("13 | Anodised leading edge", (0.14, 0.137, 0.124), 0.72, 0.31, 0.76)
rubber = surface("14 | Bellows", (0.018, 0.016, 0.014), 0.12, 0.64)
trim = surface("15 | Charcoal twill", (0.036, 0.034, 0.029), 0.1, 0.7, 0.47, 2)
leather = surface("16 | Hide", (0.074, 0.039, 0.022), 0.12, 0.54, 0.6, 1.5)
amber = surface("17 | Spice amber", (1, 0.29, 0.036), 0.1, 0.22, light=4.0)
ice = surface("18 | Pilot crystal", (0.66, 0.92, 1), 0.03, 0.18, light=5.0)
red = surface("19 | Status", (0.97, 0.045, 0.011), 0.04, 0.16, light=3.5)
cyan = surface("20 | Phosphor", (0.12, 0.67, 0.82), 0.06, 0.21, light=2.5)
