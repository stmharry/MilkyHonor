// Keep a native mouse capture in both engines. Dispatch the moves in-page so
// one drag can span more than the viewport without waiting on Playwright for
// each frame. The stage handles every move, including the six-pixel dead zone.
export async function checkHomeTurns(page, id, prefix) {
  const spot = page.locator('#spot')
  const rect = await spot.boundingBox()
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * 0.3)
  const pointer = await spot.evaluateHandle((el) => {
    const drag = {}
    el.addEventListener('pointerdown', (event) => (drag.down = event), { once: true })
    return drag
  })
  try {
    await page.mouse.down()
    const result = await pointer.evaluate(measureTurns, { id, prefix })
    console.log(prefix, id, 'full turn', result)
    return result
  } finally {
    await page.mouse.up()
    await pointer.dispose()
  }
}

async function measureTurns({ down }, { id, prefix }) {
  const spot = document.getElementById('spot')
  const actor = window.actor()
  const camera = window.homeCamera
  const rect = spot.getBoundingClientRect()
  const label = prefix + ' ' + id
  if (!down || !spot.hasPointerCapture(down.pointerId)) throw Error(label + ' missed the stage drag')
  const transform = () => ({ scale: actor.scale.toArray(), x: actor.position.x })
  const initial = transform()
  const point = actor.position.clone()
  const minimum = [Infinity, Infinity, Infinity, Infinity]

  // Project the rendered skin, excluding the podium. A turning silhouette
  // can move sideways even when the group's own anchor stays perfectly fixed.
  function check(target) {
    const actual = transform()
    const yaw = actor.rotation.y
    const margins = [Infinity, Infinity, Infinity, Infinity]
    actor.traverseVisible((mesh) => {
      if (!mesh.isMesh) return
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera)
        const x = ((point.x + 1) * innerWidth) / 2
        const y = ((1 - point.y) * innerHeight) / 2
        margins[0] = Math.min(margins[0], y - rect.top)
        margins[1] = Math.min(margins[1], rect.right - x)
        margins[2] = Math.min(margins[2], rect.bottom - y)
        margins[3] = Math.min(margins[3], x - rect.left)
      }
    })
    const fail = (reason) => {
      const details = {
        target,
        yaw,
        initial,
        actual,
        marginsTopRightBottomLeft: margins,
        stage: rect.toJSON(),
      }
      throw Error(label + ' ' + reason + ' ' + JSON.stringify(details))
    }
    if (
      window.actor() !== actor ||
      actor.children[0].name !== id ||
      document.querySelector('#menu').dataset.hero !== id
    )
      fail('hero changed')
    // Allow one CSS pixel of pointer rounding and one frame of idle sway.
    if (!(Math.abs(yaw - target) <= 4 / spot.clientWidth + 0.004)) fail('missed yaw (radians)')
    if (!actual.scale.every((s, i) => s === initial.scale[i] && s > 0 && Number.isFinite(s)))
      fail('scale changed')
    if (actual.x !== initial.x || !Number.isFinite(actual.x)) fail('anchor moved')
    if (!margins.every(Number.isFinite)) fail('invalid silhouette')
    if (Math.min(...margins) < -0.5) fail('clipped silhouette')
    margins.forEach((value, i) => (minimum[i] = Math.min(minimum[i], value)))
  }

  let x = down.clientX
  function move(clientX) {
    const event = new PointerEvent('pointermove', {
      bubbles: true,
      pointerId: down.pointerId,
      pointerType: 'mouse',
      isPrimary: true,
      buttons: 1,
      clientX,
      clientY: down.clientY,
    })
    spot.dispatchEvent(event)
    x = event.clientX
  }

  const frame = () => new Promise((done) => requestAnimationFrame(done))
  check(actor.rotation.y)
  move(x + 10)
  move(down.clientX)
  try {
    // Correct for the hero's initial facing and the idle sway on each frame.
    // Home queues its next draw before these frame callbacks.
    for (let step = 0; step <= 16; step++) {
      const target = (step * Math.PI) / 8
      move(x + ((target - actor.rotation.y) * spot.clientWidth) / 4)
      await frame()
      check(target)
    }
  } finally {
    // Restore the original facing and zero the throw velocity before release.
    move(down.clientX)
    move(down.clientX)
    await frame()
  }
  return { ...initial, minMarginsTopRightBottomLeft: minimum.map(Math.round) }
}
