"""A GStreamer pipeline that ends in an appsink called "out": listened to, and taken down for good."""

from gi.repository import Gst


def listen(pipe, on_sample, on_error, *more):
    pipe.get_by_name("out").connect("new-sample", on_sample)
    bus = pipe.get_bus()
    bus.add_signal_watch()
    bus.connect("message::error", on_error, *more)
    pipe.set_state(Gst.State.PLAYING)


def take_down(pipe, on_sample, on_error):
    """The handlers hold the pipeline and the pipeline holds the handlers, which Python cannot see. Left
    connected, every zoom keeps its pipeline and two sockets, and after some 500 there is no file left to open."""
    bus = pipe.get_bus()
    bus.remove_signal_watch()
    bus.disconnect_by_func(on_error)
    pipe.get_by_name("out").disconnect_by_func(on_sample)
    pipe.set_state(Gst.State.NULL)
