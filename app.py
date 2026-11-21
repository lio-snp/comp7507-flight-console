"""Local Dash workspace for the seven chapters in Aviation Offline Routes."""
from contextlib import closing
from dash import ClientsideFunction, Dash, Input, Output, dcc, html
from flask import abort, jsonify, request, send_file
from pathlib import Path
import plotly
from workbook import Reader, Scope, connect

app = Dash(__name__, title="Flight Console · Aviation resilience", serve_locally=True, update_title=None, external_scripts=["/vendor/plotly.js", "/vendor/d3.js"])
app.layout = html.Div([
    dcc.Location(id="location", refresh=False),
    dcc.Store(id="workspace-ready"),
    html.Div(id="atlas", children=html.P("Opening the aviation workbench…", className="loading")),
])
app.clientside_callback(ClientsideFunction(namespace="atlas", function_name="mount"),
                        Output("workspace-ready", "data"), Input("location", "pathname"))


@app.server.get('/vendor/plotly.js')
def plotting_library():
    return send_file(Path(plotly.__file__).parent/'package_data'/'plotly.min.js', conditional=True)


@app.server.get('/vendor/d3.js')
def geography_library():
    return send_file(Path(__file__).parent/'vendor'/'d3.min.js', conditional=True)


@app.server.get('/geometry/world')
def globe_geometry():
    response = send_file(Path(__file__).parent/'data'/'world-110m.json.gz', mimetype='application/json', conditional=False)
    response.headers['Content-Encoding'] = 'gzip'
    return response


@app.server.get('/study/<view>')
def view_data(view):
    try:
        scope = Scope.parse(request.args)
        with closing(connect()) as db:
            reader = Reader(db, scope)
            if view == 'overview': result = reader.operations(overview=True)
            elif view == 'operations': result = reader.operations()
            elif view == 'routes': result = reader.routes()
            elif view == 'route-day': result = reader.route_day(request.args.get('day',''))
            elif view == 'trend': result = reader.route_trend(request.args.get('o',''),request.args.get('b',''))
            elif view == 'traffic': result = reader.traffic()
            elif view == 'records': result = reader.traffic_page(request.args.get('term',''), int(request.args.get('page',0)))
            elif view == 'finance': result = reader.finance()
            elif view == 'evidence': result = reader.evidence()
            elif view == 'audit': result = reader.audit()
            else: abort(404)
    except ValueError:
        abort(400, 'Invalid study selector')
    return jsonify(result)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8067)
    app.run(host="127.0.0.1", port=parser.parse_args().port, debug=False)
