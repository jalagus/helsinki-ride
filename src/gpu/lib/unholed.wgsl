/** What the shadow pass compares with the material's `cut`. A kind that is quicker at it may have its own. */
fn holes(p: Point) -> f32 { return surface(p).alpha; }
