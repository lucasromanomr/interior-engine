import { modoParede } from '../assets/catalog.js';
import { foregroundAboveFloor, foregroundPlane, roofPlane, restoreGroup } from './visibility.js';

export function createFloorSession({
  state,
  getEditor,
  loader,
  findBuilding,
  quarterTurn,
  setFrame,
  selectBuilding,
  dispose,
  clip,
  createSlab,
  attachFacade,
  invalidateShadows,
  updateLight,
  updatePanel,
  updateLabels,
  showNotice,
  floorHeight,
}) {
  function enterBuilding(id, floor) {
    if (state.dentro) leaveBuilding(false);
    const building = findBuilding(id);
    const outsideQuarter = state.quarto;
    if (!state.jogo) setFrame(building.mundo);
    const xs = building.p.map((point) => point[0]),
      ys = building.p.map((point) => point[1]);
    const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const count = state.e.mudou[id]?.andares || building.andares;
    selectBuilding(null);
    // The game and effects still consume these interior state fields directly.
    state.dentro = {
      id,
      B: building,
      n: count,
      k: 0,
      h: 0,
      foco: 0,
      vez: 0,
      caixa: bounds,
      centro: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
      raio: Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) / 2,
      pisos: new Map(),
      malhas: new Map(),
      fora: { zoom: state.zoom, pan: state.pan.clone(), quarto: outsideQuarter },
    };
    if (!state.jogo) {
      state.zoom = 1;
      state.pan.set(0, 0);
    }
    state.render.localClippingEnabled = true;
    const neighborhoodGroups =
      state.bairro
        ?.grupos()
        .slice(1)
        .filter((group) => !state.jogo || group.name !== 'casas') || [];
    for (const group of [...state.fixos.slice(1), ...neighborhoodGroups])
      clip(group, state.jogo ? foregroundAboveFloor : foregroundPlane);
    clip(state.predios.get(id), roofPlane);
    return goToFloor(floor ?? Math.min(count - 1, 5));
  }

  function releaseMesh(interior, key, mesh) {
    const walls = mesh.userData.muros;
    const project = interior.pisos.get(parseInt(key));
    const keepGround = getEditor().celular && key === '0/jogo';
    if (keepGround) loader.keepGroundMesh(interior.id, project, mesh);
    else if (
      !walls ||
      !state.fx?.modulos.materiais?.reserva(mesh, project, key.endsWith('/jogo'), dispose)
    )
      return dispose(mesh);
    if (!walls) return;
    cancelAnimationFrame(walls.pedido);
    walls.pedido = 0;
    walls.junta([]);
    walls.tampa = null;
    walls.portas = null;
    walls.prende([]);
  }

  function leaveBuilding(restoreSelection = true) {
    const interior = state.dentro;
    if (!interior) return;
    state.dentro = null;
    for (const [key, mesh] of interior.malhas) releaseMesh(interior, key, mesh);
    if (interior.tampa) dispose(interior.tampa);
    [...state.fixos, ...(state.bairro?.grupos() || []), ...state.predios.values()].forEach(
      restoreGroup,
    );
    state.bairro?.acerta();
    state.render.localClippingEnabled = !!state.jogo;
    if (!state.jogo) {
      state.zoom = interior.fora.zoom;
      state.pan.copy(interior.fora.pan);
      if (state.quadro) {
        setFrame(null);
        state.quarto = interior.fora.quarto;
      }
    }
    showNotice(null);
    updateLight();
    updateLabels();
    if (restoreSelection) selectBuilding(interior.id);
  }

  async function goToFloor(floor) {
    const interior = state.dentro;
    if (!interior || floor < 0 || floor >= interior.n) return;
    const request = ++interior.vez;
    interior.k = floor;
    interior.foco = 0;
    updatePanel();
    const isCurrent = () => state.dentro === interior && interior.vez === request;
    try {
      let project = interior.pisos.get(floor);
      if (!project) {
        if (!state.jogo) showNotice('loading', floor);
        if (!loader.isPreparing(interior.id, floor)) {
          await new Promise((resolve) => setTimeout(resolve, 16));
          if (!isCurrent()) return;
        }
        project = await loader.prepareFloor(interior.id, floor);
        if (!isCurrent()) return;
        interior.pisos.set(floor, project);
      }
      // Leave the current floor in view while its replacement is built off-scene.
      let preparedMesh;
      if (getEditor().celular && state.jogo && !interior.malhas.has(floor + '/jogo')) {
        // Effects can dispose reservations when disabled. Take an available mesh before yielding.
        preparedMesh = loader.reservedMesh(project, true);
        if (!preparedMesh) {
          await loader.prewarmFloor(interior.id, floor, project);
          if (!isCurrent()) return;
          preparedMesh = loader.takePrewarmedMesh(interior.id, floor, project);
          if (!preparedMesh) throw new Error(`Could not prepare floor ${interior.id}/${floor}`);
        }
      }
      if (
        !state.jogo &&
        modoParede() !== 'cortadas' &&
        !interior.malhas.has(floor + '/muros') &&
        !loader.reservedMesh(project)
      ) {
        preparedMesh = await getEditor().adiantaPiso(project, quarterTurn(), false);
        if (isCurrent()) {
          state.windowLighting.enableMeshes(preparedMesh);
          await state.fx?.aqueceFora?.(preparedMesh);
        }
        if (!isCurrent() || modoParede() === 'cortadas') {
          dispose(preparedMesh);
          preparedMesh = null;
          if (!isCurrent()) return;
        }
      }
      interior.aberto = project;
      interior.h = floorHeight(interior.B, floor);
      replaceSlab(interior);
      showFloorMesh(preparedMesh);
      updateLight();
      updatePanel();
      updateLabels();
      if (!state.jogo) showNotice(null);
      return true;
    } catch (error) {
      console.error(error);
      if (isCurrent()) showNotice('error');
    }
  }

  function replaceSlab(interior) {
    if (interior.tampa) dispose(interior.tampa);
    state.cena.add((interior.tampa = createSlab(interior)));
  }

  function showFloorMesh(preparedMesh) {
    const interior = state.dentro;
    if (!interior?.aberto || interior.aberto !== interior.pisos.get(interior.k)) return;
    const mode = modoParede();
    const movingWalls = !state.jogo && mode !== 'cortadas';
    // Fixed cutaway walls are baked separately for each quarter turn.
    const key = interior.k + (state.jogo ? '/jogo' : movingWalls ? '/muros' : '/' + quarterTurn());
    const meshes = interior.malhas;
    const isNew = !meshes.has(key);
    let mesh = meshes.get(key);
    if (!mesh) {
      mesh =
        preparedMesh ||
        loader.takePrewarmedMesh(interior.id, interior.k, interior.aberto) ||
        ((state.jogo || movingWalls) && loader.reservedMesh(interior.aberto, true));
      if (!mesh) {
        mesh = getEditor().desenhaPiso(interior.aberto, quarterTurn(), !!state.jogo, movingWalls);
        state.windowLighting.enableMeshes(mesh);
      }
      // Wall groups move, but their child mesh transforms stay fixed.
      mesh.traverse((object) => {
        if (!object.isMesh || !object.matrixAutoUpdate) return;
        object.updateMatrix();
        object.matrixAutoUpdate = false;
      });
      mesh.matrixAutoUpdate = false;
    }
    meshes.delete(key);
    meshes.set(key, mesh);
    while (meshes.size > (getEditor().celular ? 3 : 6)) {
      const [oldKey, oldMesh] = meshes.entries().next().value;
      releaseMesh(interior, oldKey, oldMesh);
      meshes.delete(oldKey);
    }
    // Three.js updates the transforms of invisible children too. Keep unused floors detached.
    for (const other of meshes.values()) {
      if (other === mesh) continue;
      other.visible = false;
      other.removeFromParent();
    }
    if (!mesh.parent) state.cena.add(mesh);
    mesh.visible = true;
    mesh.position.set(
      interior.caixa[0],
      interior.h + (interior.k ? 0.02 : 0.13),
      -interior.caixa[3],
    );
    mesh.updateMatrix();
    if (interior.tampa && interior.tampa.userData.fachada !== (!!state.jogo || movingWalls))
      replaceSlab(interior);
    const walls = mesh.userData.muros;
    if (walls)
      walls.mexeu = (finished) => {
        state.sujo = true;
        if (finished) invalidateShadows();
      };
    if (walls && movingWalls) {
      const turn = quarterTurn();
      const facadeChanged = walls.tampa !== interior.tampa;
      if (facadeChanged) attachFacade(interior, mesh);
      walls.poe(
        mode === 'inteiras'
          ? () => false
          : mode === 'baixas'
            ? () => true
            : (key) => key[2 + turn] === '0',
        isNew || facadeChanged,
      );
    }
    invalidateShadows();
  }

  return { enterBuilding, leaveBuilding, goToFloor, showFloorMesh };
}
