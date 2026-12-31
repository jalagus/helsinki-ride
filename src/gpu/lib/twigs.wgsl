/** Which line of the table of twigs the i-th twig of a mesh is. */
fn twigRow(i: u32, rows: vec2f) -> u32 { return u32(rows.x + 0.5) + i % u32(rows.y + 0.5); }
fn twigCell(row: u32) -> vec2u { let across = textureDimensions(places).x / 4u; return vec2u(row % across * 4u, row / across); }
