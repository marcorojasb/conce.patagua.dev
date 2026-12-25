# Lupa monótona: escala S0 en el centro que baja suave hasta la compresión de
# asinh (R0). Se integra la escala, así nunca aprieta un anillo (la versión
# anterior, r·(1+(S0-1)e^{-(r/R1)²}) dentro de asinh, apretaba 10 veces el
# anillo de 3 a 4,5 km: Hualpén, los puentes y San Pedro).
import math, os
import numpy as np
LAT0 = -36.85; KX = 111.32 * math.cos(math.radians(LAT0)); KY = 110.57


def kxy(lat, lon):
    return np.array([(lon + 73.0) * KX, (lat - LAT0) * KY])


# Centro de la lupa (lat, lon): la plaza de la Independencia salvo que se pida otro.
CENTER = (float(os.environ.get('CLAT', '-36.8270')), float(os.environ.get('CLON', '-73.0498')))
C = kxy(*CENTER)

# Lupa del plano (23 dic 2026): 2,2× en el centro, pareja hasta unos 4 km y
# comprimida como asinh desde 8 km. Con 3/3/6 el centro (que el esqueleto
# junta en pocos nudos) se llevaba el espacio y Talcahuano quedaba apretado.
S0 = float(os.environ.get('S0', '2.2'))
R1 = float(os.environ.get('R1', '4'))
R0 = float(os.environ.get('R0', '8'))
# Lupas de más, para otros núcleos densos de la red, aplicadas sobre la del
# centro: «lat,lon,s,r;…», s veces en su centro y r en km del dibujo. Cada una
# también integra su escala (1 + (s − 1)·e^(−(ρ/r)²)), así que no aprieta nada:
# solo empuja hacia afuera lo que la rodea.
FOCI = [tuple(float(x) for x in f.split(',')) for f in os.environ.get('FOCI', '-36.745,-73.105,1.8,1.8').split(';') if f.strip()]
# Carpeta de trabajo de layout.py (entradas y salidas intermedias).
WORK = os.environ.get('WORK', '/tmp/diagram-layout/')


def _integrate(r, s):
    return np.concatenate([[0], np.cumsum((s[1:] + s[:-1]) / 2 * np.diff(r))])


def _radial(p, c, r, h):
    d = np.asarray(p, float) - c; rr = math.hypot(*d)
    if rr < 1e-9:
        return np.asarray(c, float).copy()
    return c + d * (np.interp(rr, r, h) / rr)


class Lens:
    def __init__(self, S0=S0, R1=R1, R0=R0, foci=FOCI):
        self.r = np.linspace(0, 80, 8001)
        s = (1 + (S0 - 1) * np.exp(-(self.r / R1) ** 2)) / np.sqrt(1 + (self.r / R0) ** 2)
        self.h = _integrate(self.r, s)
        # Cada lupa de más: su centro ya pasado por las anteriores y su tabla.
        self.foci = []
        for lat, lon, fs, fr in foci:
            c = self(kxy(lat, lon))
            self.foci.append((c, _integrate(self.r, 1 + (fs - 1) * np.exp(-(self.r / fr) ** 2))))

    def __call__(self, p):
        q = _radial(p, C, self.r, self.h)
        for c, h in self.foci:
            q = _radial(q, c, self.r, h)
        return q

    def ll(self, lat, lon):
        return self(kxy(lat, lon))
