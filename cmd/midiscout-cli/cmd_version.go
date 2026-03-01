package main

import (
	"encoding/json"
	"fmt"
	"os"
)

func runVersion() {
	out, _ := json.Marshal(struct {
		Version string `json:"version"`
	}{Version: version})
	fmt.Println(string(out))
	os.Exit(0)
}
