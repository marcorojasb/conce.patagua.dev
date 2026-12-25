# Trazado del plano esquemático de la red (npm run diagram:layout). Nada a mano:
#
#  1. arterias: las calles que más usan los autos y las micros, ya contadas
#     (data/diagram-layout/arterias.json, de arterias/: modelo de viajes en
#     auto con la red OSM y la población de WorldPop, más los recorridos del
#     GTFS; ver arterias/model.py).
#  2. inputs.ts: recorridos, vía del Biotrén, lugares clave, costa y río,
#     de los datos del repo.
#  3. skeleton.py: todo a la escala del dibujo (con la lupa de lens.py), se
#     engruesa, se une y se adelgaza a un esqueleto: calles paralelas que en el
#     dibujo serían una quedan en una.
#  4. octi.py: el esqueleto en una grilla de 8 direcciones, sin cruces, con el
#     mismo orden de giro en cada cruce y el río y la costa dentro del cálculo.
#  5. export.py: src/data/network-diagram-skeleton.generated.ts.
#
# Después: npm run diagram:build (pone los recorridos sobre el esqueleto y
# dibuja los afiches). Necesita Python 3 con requirements.txt.
import os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))


def run(cmd, env):
    print('»', ' '.join(os.path.basename(c) if c.endswith(('.py', '.ts')) else c for c in cmd), flush=True)
    subprocess.run(cmd, check=True, env=env, cwd=REPO)


def main():
    work = tempfile.mkdtemp(prefix='diagram-layout-') + '/'
    env = {**os.environ, 'WORK': work}
    try:
        shutil.copy(os.path.join(REPO, 'data/diagram-layout/arterias.json'), work + 'strokes.json')
        run(['node', '--experimental-strip-types', '--no-warnings', os.path.join(HERE, 'inputs.ts'), work], env)
        for step in ('skeleton.py', 'octi.py', 'export.py'):
            run([sys.executable, os.path.join(HERE, step)], env)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()
