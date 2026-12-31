import test from "node:test";
import assert from "node:assert/strict";
import * as scene from "../tools/scene-objects.mjs";

test("an animation belongs to its component even on renamed or inactive scenery", () => {
  const animation = {
    __type: "RTECustomAnimConfig,Assembly-CSharp",
    ConfigName: "Fire_09", PlayAnimName: "", UseSpriteSortConfig: true,
  };
  const renderer = {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    sprite: { _ES3Ref: "3670722625296707492" },
  };
  for (const section of ["Design", "SceneTemplate", "Art"]) {
    const root = { name: "Custom_FrameAnim", components: [], children: [
      { name: "火焰", active: false, components: [renderer, animation] },
    ] };
    const [parent, child] = scene.sceneObjects({ [section]: { value: root } }, 0);
    assert.equal(parent.animation, undefined);
    assert.equal(child.animation, animation);
    assert.equal(child.on, false);
  }
});

test("adding a clip keeps scene sorting and leaves no static texture or custom pivot", () => {
  const renderer = {
    __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
    sortingLayerName: "Chara", sortingOrder: 3, sprite: null,
  };
  for (const clip of [null, "燃烧"]) {
    const sprite = {
      __type: "CustomSpriteRenderEditor,Project.Scripts.Runtime",
      Config: {
        SortName: "Chara", SortOrder: 3, IsCustomPivot: true,
        SpriteTexture: { ReferenceType: 1021, Key: null },
      },
    };
    const [anim, editor, picture] = scene.sceneAnimationParts("Fire_09", clip, [renderer, sprite]);
    assert.deepEqual(anim, {
      __type: "RTECustomAnimConfig,Project.Scripts.Runtime",
      ConfigName: "Fire_09", PlayAnimName: clip ?? "", UseSpriteSortConfig: true,
    });
    assert.equal(picture, renderer);
    assert.equal(editor.Config.SortOrder, 3);
    assert.equal(editor.Config.EffectSetConfig, true);
    assert.equal(editor.Config.IsCustomPivot, false);
    assert.equal(editor.Config.SpriteTexture.Key, null);
  }
});
