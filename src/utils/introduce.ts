export const introduce = (lx, ty, rx, by, xc, yc, h, w) => {
  return [(xc - lx)/(rx-lx)*w, (yc - ty)/(by-ty)*h]
}