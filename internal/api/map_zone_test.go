package api

import (
	"slices"
	"strings"
	"testing"

	"github.com/Bestbow35/rackward/internal/model"
	"github.com/Bestbow35/rackward/internal/store"
)

func TestMapZonesAPI(t *testing.T) {
	st, _ := labStore(t)
	srv := apiServer(t, Deps{Data: st, Auth: AuthConfig{Mode: AuthNone}})
	save := func(body string, want int) {
		t.Helper()
		if resp, out := do(t, nil, "PUT", srv.URL+"/api/layout", body); resp.StatusCode != want {
			t.Fatalf("save: %d %s, want %d", resp.StatusCode, out, want)
		}
	}
	read := func() Topology {
		t.Helper()
		resp, body := do(t, nil, "GET", srv.URL+"/api/topology", "")
		if resp.StatusCode != 200 {
			t.Fatalf("topology: %d %s", resp.StatusCode, body)
		}
		return decode[Topology](t, body)
	}
	first := read()
	if len(first.Zones) != 0 {
		t.Fatal("zones before any were added")
	}
	id := first.Nodes[0].ID
	// A client with no cable isn't drawn. Saving while it's hidden must
	// keep its membership so the next connection can put it back.
	hidden, err := st.AddManualDevice(t.Context(), store.ManualDevice{Name: "handset", Kind: model.KindClient})
	if err != nil {
		t.Fatal(err)
	}
	save(`{"positions":[{"device_id":"`+id+`","x":100,"y":70}],"zones":[
		{"id":"room","name":"Server room","color":"rose","x":-10,"w":720,"h":400,"collapsed":true,"members":[]},
		{"id":"rack","name":"Rack 01","parent":"room","color":"blue","w":360,"h":230,"locked":true,"members":["`+hidden+`","`+id+`"]}]}`, 200)
	save(`{"positions":[{"device_id":"`+id+`","x":110,"y":75}]}`, 200) // old clients omit zones
	save(`{"zones":null}`, 200)
	save(`{"zones":[{"id":"bad","name":"bad","color":"blue","w":201.5,"h":120}]}`, 400)
	save(`{"zones":[{"id":"bad","name":"bad","color":"blue","w":201,"h":120,"parent":"bad"}]}`, 400)
	got := read()
	if len(got.Zones) != 2 || !got.Zones[0].Collapsed || got.Zones[0].Members == nil || !got.Zones[1].Locked ||
		got.Zones[1].Parent != "room" || len(got.Zones[1].Members) != 2 || !slices.Contains(got.Zones[1].Members, hidden) {
		t.Fatalf("saved zones: %+v", got.Zones)
	}
	if len(got.Nodes) != len(first.Nodes) || len(got.Links) != len(first.Links) {
		t.Error("zones changed which devices or links were served")
	}
	if code, data := showGet(t, srv.URL, "topology", ""); code != 200 || strings.Contains(data, `"zones"`) || strings.Contains(data, hidden) {
		t.Errorf("the showcase should leave out zones: %d %.150s", code, data)
	}
	save(`{"zones":[]}`, 200)
	if after := read(); len(after.Zones) != 0 || after.Nodes[0].Position == nil || after.Nodes[0].Position.X != 110 {
		t.Error("clearing zones should leave device positions alone")
	}
}

func TestViewerCanSeeButNotChangeMapZones(t *testing.T) {
	l, viewer, _ := newViewerLab(t, nil)
	if code := l.code(t, l.c, "PUT", "/api/layout", `{"zones":[{"id":"lab","name":"Lab","color":"blue","w":500,"h":200}]}`); code != 200 {
		t.Fatalf("admin save: %d", code)
	}
	if code := l.code(t, viewer, "PUT", "/api/layout", `{"zones":[]}`); code != 403 {
		t.Errorf("viewer save: %d", code)
	}
	resp, body := do(t, viewer, "GET", l.url+"/api/topology", "")
	if resp.StatusCode != 200 || len(decode[Topology](t, body).Zones) != 1 {
		t.Errorf("zone not visible to viewer: %d", resp.StatusCode)
	}
}
