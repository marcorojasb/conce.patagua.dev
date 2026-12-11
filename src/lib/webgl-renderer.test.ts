import { describe, expect, it } from 'vitest';
import { isSoftwareRenderer } from '@/lib/webgl-renderer';

describe('isSoftwareRenderer', () => {
  it('reconoce los WebGL que dibuja el procesador', () => {
    for (const renderer of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'Google SwiftShader',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'llvmpipe, or similar',
      'Mesa OffScreen softpipe',
      'Apple Software Renderer',
    ]) {
      expect(isSoftwareRenderer(renderer), renderer).toBe(true);
    }
  });

  it('una tarjeta gráfica no lo es, ni un nombre que el navegador oculta', () => {
    for (const renderer of [
      'Apple GPU',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
      'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Adreno (TM) 610',
      'Mali-G57 MC2',
      'Mozilla',
      '',
    ]) {
      expect(isSoftwareRenderer(renderer), renderer).toBe(false);
    }
  });
});
