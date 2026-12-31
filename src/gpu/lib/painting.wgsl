// What a painting knows of itself, see `Painter` in paint/painter.ts.
struct Painting { span: vec2f, depth: f32, size: f32, layer: i32 }
@group(0) @binding(0) var<uniform> own: Painting;
