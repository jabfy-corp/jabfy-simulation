"""Colour Wi-Fi bulb (Tapo L530 style): power, brightness, colour and white modes."""

import json
from pathlib import Path

import pytest

from sim.config.loader import build_devices
from sim.config.schema import SimConfig
from sim.dashboard.defaults import home_config
from sim.devices.lighting import RGBBulb
from sim.home import default_home, device_capabilities, to_sim_config, validate_command

CORE_FICHE = Path.home() / "projets/jafby_project/repos/jabfy-core-conversion/config/devices/ampoule-rgb-salon.json"
RED = {"color": {"r": 255, "g": 0, "b": 0}}


def bulb():
    return RGBBulb(id="b", location="salon", topic_prefix="zigbee2mqtt/b")


def test_a_new_bulb_is_off_in_colour_mode_with_white_colour():
    state = bulb().get_state()
    assert state["state"] == "OFF"
    assert state["color_mode"] == "hs"
    assert (state["hue"], state["saturation"]) == (0, 0)
    assert state["color"] == {"r": 255, "g": 255, "b": 255}


def test_turn_on_gives_full_brightness_and_turn_off_keeps_brightness_and_colour():
    b = bulb()
    b.apply_command("turn_on")
    assert b.get_state()["brightness"] == 254
    b.apply_command("set_brightness", {"brightness": 100})
    b.apply_command("set_color", RED)
    b.apply_command("turn_off")
    off = b.get_state()
    assert (off["state"], off["brightness"], off["color"]) == ("OFF", 100, RED["color"])
    b.apply_command("toggle")
    on = b.get_state()
    assert (on["state"], on["brightness"], on["color"]) == ("ON", 100, RED["color"])


def test_brightness_zero_switches_off_and_the_previous_level_comes_back():
    b = bulb()
    b.apply_command("turn_on")
    b.apply_command("set_brightness", {"brightness": 120})
    assert b.apply_command("set_brightness", {"brightness": 0}).success
    assert b.get_state()["state"] == "OFF"
    b.apply_command("turn_on")
    assert b.get_state()["brightness"] == 120


def test_brightness_set_while_off_is_kept_and_does_not_switch_on():
    b = bulb()
    b.apply_command("set_brightness", {"brightness": 50})
    state = b.get_state()
    assert (state["state"], state["brightness"]) == ("OFF", 50)
    b.apply_command("turn_on")
    assert b.get_state()["brightness"] == 50


@pytest.mark.parametrize("value", [-1, 255, 12.5, "100", True, None])
def test_invalid_brightness_is_refused_and_state_unchanged(value):
    b = bulb()
    b.apply_command("turn_on")
    before = b.get_state()
    assert not b.apply_command("set_brightness", {"brightness": value}).success
    assert b.get_state() == before


def test_colour_is_stored_as_integer_hue_and_saturation():
    b = bulb()
    b.apply_command("turn_on")
    assert b.apply_command("set_color", {"color": {"r": 0, "g": 255, "b": 0}}).success
    state = b.get_state()
    assert (state["hue"], state["saturation"]) == (120, 100)
    assert state["color"] == {"r": 0, "g": 255, "b": 0}
    assert state["color_mode"] == "hs"


def test_colour_value_does_not_dim_the_bulb_only_brightness_does():
    b = bulb()
    b.apply_command("turn_on")
    b.apply_command("set_color", {"color": {"r": 128, "g": 0, "b": 0}})
    state = b.get_state()
    assert state["color"] == {"r": 255, "g": 0, "b": 0}
    assert state["saturation"] == 100
    assert state["brightness"] == 254


def test_colour_changed_while_off_is_kept_and_does_not_switch_on():
    b = bulb()
    assert b.apply_command("set_color", RED).success
    state = b.get_state()
    assert (state["state"], state["color"]) == ("OFF", RED["color"])
    b.apply_command("turn_on")
    assert b.get_state()["color"] == RED["color"]


@pytest.mark.parametrize("color", [
    {"r": 256, "g": 0, "b": 0}, {"r": -1, "g": 0, "b": 0}, {"r": 1.5, "g": 0, "b": 0},
    {"r": True, "g": 0, "b": 0}, {"r": "255", "g": 0, "b": 0}, {"r": 255, "g": 0},
    {"r": 1, "g": 2, "b": 3, "a": 4}, "red", None,
])
def test_invalid_colour_is_refused_and_state_unchanged(color):
    b = bulb()
    b.apply_command("set_color", RED)
    before = b.get_state()
    assert not b.apply_command("set_color", {"color": color}).success
    assert b.get_state() == before


def test_white_mode_uses_kelvin_converted_to_mired_and_replaces_the_colour():
    b = bulb()
    b.apply_command("turn_on")
    b.apply_command("set_color", RED)
    assert b.apply_command("set_color_temp", {"temperature": 2700}).success
    state = b.get_state()
    assert state["color_mode"] == "color_temp"
    assert state["color_temp"] == 370
    assert state["color"]["r"] > state["color"]["b"]
    assert state["color"] != RED["color"]


@pytest.mark.parametrize("kelvin, mired", [(2500, 400), (6500, 154)])
def test_white_range_bounds_are_accepted(kelvin, mired):
    b = bulb()
    assert b.apply_command("set_color_temp", {"temperature": kelvin}).success
    assert b.get_state()["color_temp"] == mired


@pytest.mark.parametrize("kelvin", [2499, 6501, 0, 2700.5, "4000", True, None])
def test_white_outside_2500_6500_is_refused_and_state_unchanged(kelvin):
    b = bulb()
    before = b.get_state()
    assert not b.apply_command("set_color_temp", {"temperature": kelvin}).success
    assert b.get_state() == before


def test_white_changed_while_off_is_kept_and_a_new_colour_returns_to_colour_mode():
    b = bulb()
    b.apply_command("set_color_temp", {"temperature": 6500})
    assert b.get_state()["state"] == "OFF"
    b.apply_command("turn_on")
    assert b.get_state()["color_mode"] == "color_temp"
    b.apply_command("set_color", RED)
    state = b.get_state()
    assert state["color_mode"] == "hs"
    assert state["color"] == RED["color"]


def test_colour_comes_back_after_white_mode_is_left_and_power_cycled():
    b = bulb()
    b.apply_command("set_color", {"color": {"r": 0, "g": 0, "b": 255}})
    b.apply_command("turn_on")
    b.apply_command("turn_off")
    b.apply_command("turn_on")
    assert b.get_state()["color"] == {"r": 0, "g": 0, "b": 255}


def test_catalog_offers_the_five_core_actions_plus_white():
    actions = [item["action"] for item in device_capabilities("rgb_bulb")["actions"]]
    assert set(actions) == {"turn_on", "turn_off", "toggle", "set_brightness", "set_color",
                            "set_color_temp"}
    assert validate_command("rgb_bulb", "set_color_temp", {"temperature": 2700}) == {"temperature": 2700}
    with pytest.raises(ValueError):
        validate_command("rgb_bulb", "set_color_temp", {"temperature": 7000})


def test_default_home_has_the_colour_bulb_in_the_living_room():
    home = default_home()
    device = next(item for item in home.devices if item.id == "salon_rgb")
    assert (device.type, device.room_id) == ("rgb_bulb", "salon")
    assert device.name == "Ampoule couleur du salon"
    config = to_sim_config(home, home_config())
    built = {item.id: item for item in build_devices(config)}
    assert isinstance(built["salon_rgb"], RGBBulb)
    assert built["salon_rgb"].command_topic == "zigbee2mqtt/sim_maison_salon_rgb/set"
    assert built["salon_rgb"].telemetry_topic == "zigbee2mqtt/sim_maison_salon_rgb"


def test_default_home_keeps_the_existing_lamp_and_automation():
    home = default_home()
    assert {"salon_lamp", "salon_motion"} <= {device.id for device in home.devices}
    assert [a.target_device_id for a in home.automations] == ["salon_lamp"]


CORE_ACTIONS = {"turn_on", "turn_off", "toggle", "set_brightness", "set_color"}


def test_ids_topic_and_actions_match_what_the_core_expects():
    # Core sends zigbee2mqtt/<entity>/set with entity "sim_maison_salon_rgb" (morceau 2).
    home = default_home()
    built = {d.id: d for d in build_devices(to_sim_config(home, home_config()))}
    assert built["salon_rgb"].command_topic == "zigbee2mqtt/sim_maison_salon_rgb/set"
    actions = {item["action"] for item in device_capabilities("rgb_bulb")["actions"]}
    assert CORE_ACTIONS <= actions
    assert validate_command("rgb_bulb", "set_color", {"color": {"r": 255, "g": 0, "b": 0}})


@pytest.mark.skipif(not CORE_FICHE.exists(), reason="core sheet not checked out")
def test_the_core_device_sheet_lines_up_with_the_simulated_bulb():
    fiche = json.loads(CORE_FICHE.read_text(encoding="utf-8"))
    home = default_home()
    device = next(item for item in home.devices if item.id == fiche["id"])
    assert device.type == fiche["@type"]
    actions = {item["action"] for item in device_capabilities(device.type)["actions"]}
    assert set(fiche["actions"]) <= actions


def test_a_core_style_set_color_payload_changes_the_simulated_bulb():
    from sim.emitters.mqtt import _payload_to_action
    action, params = _payload_to_action({"color": {"r": 255, "g": 0, "b": 0}})
    b = bulb()
    b.apply_command("turn_on")
    assert b.apply_command(action, params).success
    assert b.get_state()["color"] == RED["color"]
