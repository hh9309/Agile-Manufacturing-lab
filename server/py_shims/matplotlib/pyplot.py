import json
import os


class _Axis:
    def __init__(self):
        self.title = ""
        self.xlabel = ""
        self.ylabel = ""
        self.x_labels = []
        self.series = []
        self.has_legend = False
        self.grid_enabled = False

    def set_title(self, title, **kwargs):
        self.title = str(title)

    def set_xlabel(self, label, **kwargs):
        self.xlabel = str(label)

    def set_ylabel(self, label, **kwargs):
        self.ylabel = str(label)

    def set_xticks(self, ticks, labels=None, **kwargs):
        if labels is not None:
            self.x_labels = [str(x) for x in labels]

    def set_xticklabels(self, labels, **kwargs):
        self.x_labels = [str(x) for x in labels]

    def legend(self, *args, **kwargs):
        self.has_legend = True

    def grid(self, visible=True, **kwargs):
        self.grid_enabled = bool(visible)

    def bar(self, x, height, width=0.35, label="", color=None, **kwargs):
        x_list = list(x)
        h_list = [float(v) for v in height]
        if not self.x_labels and all(isinstance(v, str) for v in x_list):
            self.x_labels = [str(v) for v in x_list]
        self.series.append({
            "kind": "bar",
            "label": str(label) if label else f"Series {len(self.series) + 1}",
            "x": [str(v) if isinstance(v, str) else float(v) for v in x_list],
            "y": h_list,
            "color": color,
        })

    def barh(self, y, width, height=0.5, label="", color=None, **kwargs):
        y_list = list(y)
        w_list = [float(v) for v in width]
        if not self.x_labels and all(isinstance(v, str) for v in y_list):
            self.x_labels = [str(v) for v in y_list]
        self.series.append({
            "kind": "barh",
            "label": str(label) if label else f"Series {len(self.series) + 1}",
            "x": [str(v) for v in y_list],
            "y": w_list,
            "color": color,
        })

    def plot(self, *args, label="", color=None, linestyle="-", marker=None, **kwargs):
        if len(args) == 1:
            y_list = [float(v) for v in args[0]]
            x_list = list(range(len(y_list)))
        elif len(args) >= 2:
            x_list = [str(v) if isinstance(v, str) else float(v) for v in args[0]]
            y_list = [float(v) for v in args[1]]
        else:
            return
        if not self.x_labels and all(isinstance(v, str) for v in x_list):
            self.x_labels = [str(v) for v in x_list]
        self.series.append({
            "kind": "line",
            "label": str(label) if label else f"Series {len(self.series) + 1}",
            "x": x_list,
            "y": y_list,
            "color": color,
            "dashed": "--" in str(linestyle) or ":" in str(linestyle),
        })

    def axhline(self, y=0, label="", color=None, linestyle="--", **kwargs):
        self.series.append({
            "kind": "hline",
            "label": str(label) if label else "Reference",
            "y": [float(y)],
            "color": color,
            "dashed": True,
        })

    def to_dict(self):
        return {
            "title": self.title,
            "xlabel": self.xlabel,
            "ylabel": self.ylabel,
            "x_labels": self.x_labels,
            "series": self.series,
            "has_legend": self.has_legend or any(s.get("label") for s in self.series),
        }


class _Figure:
    def __init__(self, axes):
        self.axes = axes

    def suptitle(self, t, **kwargs):
        if self.axes and not self.axes[0].title:
            self.axes[0].title = str(t)


_figures = []
_current_ax = None


def figure(*args, **kwargs):
    ax = _Axis()
    fig = _Figure([ax])
    _figures.append(fig)
    global _current_ax
    _current_ax = ax
    return fig


def subplots(nrows=1, ncols=1, **kwargs):
    total = max(1, int(nrows) * int(ncols))
    axes = [_Axis() for _ in range(total)]
    fig = _Figure(axes)
    _figures.append(fig)
    global _current_ax
    _current_ax = axes[0]
    if total == 1:
        return fig, axes[0]
    return fig, axes


def _ensure_ax():
    global _current_ax
    if _current_ax is None:
        figure()
    return _current_ax


def title(label, **kwargs):
    _ensure_ax().set_title(label, **kwargs)


def xlabel(label, **kwargs):
    _ensure_ax().set_xlabel(label, **kwargs)


def ylabel(label, **kwargs):
    _ensure_ax().set_ylabel(label, **kwargs)


def xticks(ticks=None, labels=None, **kwargs):
    if labels is not None:
        _ensure_ax().set_xticks(ticks, labels, **kwargs)


def bar(*args, **kwargs):
    _ensure_ax().bar(*args, **kwargs)


def barh(*args, **kwargs):
    _ensure_ax().barh(*args, **kwargs)


def plot(*args, **kwargs):
    _ensure_ax().plot(*args, **kwargs)


def legend(*args, **kwargs):
    _ensure_ax().legend(*args, **kwargs)


def grid(visible=True, **kwargs):
    _ensure_ax().grid(visible, **kwargs)


def tight_layout(**kwargs):
    pass


def savefig(fname, **kwargs):
    pass


def close(*args, **kwargs):
    pass


def show(*args, **kwargs):
    out_path = os.environ.get("PY_CHART_OUT")
    if not out_path:
        return
    payload = []
    for fig in _figures:
        for ax in fig.axes:
            if ax.series:
                payload.append(ax.to_dict())
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
