"""Smart plug with energy metering (Tapo P110 style): power in W, energy in kWh."""

import pytest

from sim.config.loader import build_devices
from sim.dashboard.defaults import home_config
from sim.devices.power import SmartPlug
from sim.home import default_home, device_capabilities, to_sim_config, validate_command

HOUR_MS = 3_600_000


def plug(**kwargs):
    return SmartPlug(id="p", location="salon", topic_prefix="zigbee2mqtt/p", **kwargs)


def test_a_new_plug_is_off_with_no_power_and_no_energy():
    state = plug().get_state()
    assert (state["state"], state["power"], state["energy"]) == ("OFF", 0, 0)


def test_turn_on_turn_off_and_toggle():
    p = plug()
    assert p.apply_command("turn_on").success
    assert p.get_state()["state"] == "ON"
    assert p.apply_command("turn_off").success
    assert p.get_state()["state"] == "OFF"
    assert p.apply_command("toggle").success
    assert p.get_state()["state"] == "ON"
    p.apply_command("toggle")
    assert p.get_state()["state"] == "OFF"


def test_power_is_zero_when_off_even_after_ticking():
    p = plug()
    for _ in range(20):
        p.tick(100)
    assert p.get_state()["power"] == 0
    p.apply_command("turn_on")
    p.tick(100)
    p.apply_command("turn_off")
    assert p.get_state()["power"] == 0


def test_default_load_is_a_desktop_pc_with_a_small_variation():
    p = plug(seed=1)
    p.apply_command("turn_on")
    values = set()
    for _ in range(200):
        p.tick(100)
        power = p.get_state()["power"]
        assert 60 <= power <= 150
        values.add(power)
    assert len(values) > 10
    assert max(values) - min(values) < 30


def test_power_reads_right_after_turn_on_without_waiting_for_a_tick():
    p = plug(seed=1)
    p.apply_command("turn_on")
    assert 60 <= p.get_state()["power"] <= 150


def test_the_load_is_adjustable_per_device():
    p = plug(load_w=1000.0, seed=3)
    p.apply_command("turn_on")
    p.tick(100)
    assert 900 <= p.get_state()["power"] <= 1100


def test_energy_grows_only_while_on():
    p = plug(load_w=100.0, seed=2)
    p.tick(HOUR_MS)
    assert p.get_state()["energy"] == 0
    p.apply_command("turn_on")
    p.tick(HOUR_MS)
    on_energy = p.get_state()["energy"]
    assert 0.09 <= on_energy <= 0.11
    p.apply_command("turn_off")
    p.tick(HOUR_MS)
    assert p.get_state()["energy"] == on_energy
    p.apply_command("turn_on")
    p.tick(HOUR_MS)
    assert p.get_state()["energy"] > on_energy


@pytest.mark.parametrize("load", [-1, 3681, "100", True, float("nan"), None])
def test_an_invalid_load_is_refused(load):
    with pytest.raises(ValueError):
        plug(load_w=load)


def test_unknown_action_and_extra_parameters_are_refused():
    assert not plug().apply_command("set_brightness", {"brightness": 5}).success
    with pytest.raises(ValueError):
        validate_command("smart_plug", "turn_on", {"watts": 5})
    with pytest.raises(ValueError):
        validate_command("smart_plug", "set_brightness", {"brightness": 5})


def test_catalog_lists_the_plug_with_three_actions():
    entry = device_capabilities("smart_plug")
    assert [a["action"] for a in entry["actions"]] == ["turn_on", "turn_off", "toggle"]


def test_published_state_has_state_power_and_energy():
    p = plug()
    p.apply_command("turn_on")
    p.tick(1000)
    assert set(p.get_state()) == {"state", "power", "energy"}


def test_the_default_house_has_a_neutral_salon_plug_with_its_topic():
    home = default_home()
    device = next(d for d in home.devices if d.id == "salon_prise")
    assert (device.type, device.room_id, device.name) == ("smart_plug", "salon", "Prise du salon")
    assert "PC" not in device.name
    built = {d.id: d for d in build_devices(to_sim_config(home, home_config()))}
    assert built["salon_prise"].command_topic == "zigbee2mqtt/sim_maison_salon_prise/set"
    assert isinstance(built["salon_prise"], SmartPlug)


def test_the_salon_plug_starts_on_in_the_default_house():
    home = default_home()
    built = {d.id: d for d in build_devices(to_sim_config(home, home_config()))}
    assert built["salon_prise"].state is True
    assert built["salon_prise"].power_w > 0
