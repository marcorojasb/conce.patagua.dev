// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOLLOW_IDLE_MS,
  followStop,
  getFollowedStop,
  subscribeFollowExpired,
  subscribeFollowedStop,
  touchFollowedStop,
  unfollowStop,
} from './followed-stop';

describe('paradero seguido', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T08:00:00-03:00'));
  });
  afterEach(() => {
    unfollowStop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sigue y deja de seguir, avisando a quien escucha', () => {
    const changes = vi.fn();
    const stop = subscribeFollowedStop(changes);
    followStop('gtfs-stop-37477');
    expect(getFollowedStop()).toEqual({ stopId: 'gtfs-stop-37477', since: Date.now() });
    // Uno a la vez: seguir otro reemplaza al primero.
    followStop('gtfs-stop-20101');
    expect(getFollowedStop()?.stopId).toBe('gtfs-stop-20101');
    unfollowStop();
    expect(getFollowedStop()).toBeNull();
    expect(changes).toHaveBeenCalledTimes(3);
    stop();
  });

  it('se apaga solo a los 30 min sin tocar la isla, y tocarla vuelve a contar', () => {
    const expired = vi.fn();
    const stop = subscribeFollowExpired(expired);
    followStop('gtfs-stop-37477');
    vi.advanceTimersByTime(20 * 60_000);
    touchFollowedStop();
    vi.advanceTimersByTime(FOLLOW_IDLE_MS - 1);
    expect(getFollowedStop()?.stopId).toBe('gtfs-stop-37477');
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(getFollowedStop()).toBeNull();
    expect(expired).toHaveBeenCalledWith(expect.objectContaining({ stopId: 'gtfs-stop-37477' }));
    // Dejar de seguir a mano no es «se apagó solo».
    followStop('gtfs-stop-20101');
    unfollowStop();
    vi.advanceTimersByTime(FOLLOW_IDLE_MS);
    expect(expired).toHaveBeenCalledTimes(1);
    stop();
  });

  it('no escribe nada en localStorage ni en sessionStorage', () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');
    followStop('gtfs-stop-37477');
    touchFollowedStop();
    vi.advanceTimersByTime(FOLLOW_IDLE_MS);
    followStop('gtfs-stop-20101');
    unfollowStop();
    expect(local).not.toHaveBeenCalled();
  });
});
