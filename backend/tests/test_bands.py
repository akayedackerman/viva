import pytest

from app.scoring.bands import overall_band, share_out


@pytest.mark.parametrize(
    "bands, expected",
    [
        ([6, 7, 6, 6], 6.5),  # 6.25 rounds up to the half
        ([6, 6, 7, 7], 6.5),
        ([6, 7, 7, 7], 7.0),  # 6.75 rounds up to the whole
        ([6, 6, 6, 6], 6.0),
        ([9, 9, 9, 9], 9.0),
        ([0, 0, 0, 0], 0.0),
    ],
)
def test_overall(bands, expected):
    assert overall_band(bands) == expected


@pytest.mark.parametrize("bands", [[6, None, 6, 6], [None] * 4, []])
def test_no_overall_when_anything_is_missing(bands):
    assert overall_band(bands) is None


def test_criteria_are_whole_bands_that_average_to_the_level():
    assert share_out(6.5, {"a": 7.0, "b": 6.0, "c": 6.0, "d": 7.0}) == {"a": 7, "b": 6, "c": 6, "d": 7}
    assert share_out(9, {"a": 5.0, "b": 5.0}) == {"a": 9, "b": 9}
    assert share_out(1, {"a": 5.0, "b": 2.0}) == {"a": 2, "b": 1}
