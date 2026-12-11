// Sin tarjeta gráfica (un equipo virtual, un escritorio remoto, un driver que
// el navegador no acepta) WebGL igual funciona, pero lo dibuja el procesador:
// el mapa base se ve, y cada relleno grande cuesta en cada cuadro. El
// navegador lo dice en el nombre de quien dibuja.

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** El nombre es el de un WebGL dibujado por software (SwiftShader, llvmpipe, WARP de Windows). */
export function isSoftwareRenderer(renderer: string): boolean {
  return SOFTWARE.test(renderer);
}
