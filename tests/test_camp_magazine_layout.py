"""营地 AI 杂志式图文详情 · 版式存储与渲染数据契约测试（2026-12-10）。

背景：用户反馈「AI 生成的详情只有文字+图片太丑」。根因是 AI 结构化版式
（templateId / sections[].layout / mediaRefs）在后台保存时被拍平成纯文字富文本，
C 端又优先渲染富文本，导致杂志版式渲染器被架空。

本测试锁住三类不变量：
1. guide 模板（场地导览）注册、blueprint 与各 layout 配图配额；
2. 结构化 apply 后 templateId / layout / mediaRefs 完整保留、不被 manual 覆盖；
3. C 端结构化判定与手动富文本回落行为的形状契约（纯数据断言，不依赖浏览器）。
"""
import asyncio
import os
import sys
import tempfile
import unittest

# 隔离库：app 在模块级 init_db，必须在 import 之前设定
os.environ.setdefault('CLUBOS_DB_PATH', os.path.join(tempfile.mkdtemp(), 'camp_mg.db'))
os.environ.setdefault('CLUBOS_TEST_OPEN', '1')
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from db import init_db  # noqa: E402

init_db()

from clubos_domain import camp_ai_kit as kit  # noqa: E402
from clubos_domain import camp_detail_ai as dai  # noqa: E402


class GuideTemplateTest(unittest.TestCase):

    def test_guide_registered_with_expected_blueprint(self):
        t = kit.get_template('guide')
        self.assertEqual(t['id'], 'guide')
        self.assertEqual(t['name'], '场地导览')
        heads = [b['headline'] for b in t['blueprint']]
        self.assertEqual(heads, ['写在前面', '位置与交通', '实地概览',
                                 '特色天幕展示', '现场实景', '设施与服务', '到店须知'])
        self.assertEqual([b['layout'] for b in t['blueprint']],
                         ['full', 'text', 'full', 'grid', 'grid', 'split', 'text'])
        self.assertTrue(all(b['layout'] in kit.LAYOUTS for b in t['blueprint']))
        self.assertEqual(t['blueprint'][-1]['maxImages'], 0)

    def test_guide_prompt_has_navigation_guidance(self):
        p = kit.template_prompt('guide')
        self.assertIn('场地导览', p)
        self.assertIn('位置与交通', p)
        self.assertTrue('不得编造' in p or '不编造' in p)

    def test_apply_blueprint_caps_guide_images(self):
        secs = [{'headline': h, 'mediaRefs': list(range(12))}
                for h in ['写在前面', '位置与交通', '实地概览', '特色天幕展示',
                          '现场实景', '设施与服务', '到店须知']]
        out = kit.apply_blueprint(secs, 'guide', media_count=12)
        self.assertEqual(len(out), 7)
        self.assertEqual(len(out[0]['mediaRefs']), 2)   # full 首段 2 张
        self.assertEqual(len(out[3]['mediaRefs']), 4)   # grid 4 张
        self.assertEqual(out[-1]['mediaRefs'], [])      # 须知纯文字
        self.assertEqual(out[-1]['layout'], 'text')


class StructuredDetailContractTest(unittest.TestCase):

    MEDIA = [
        {'url': '/static/uploads/1/camp/a.jpg', 'source': 'gallery',
         'caption': '开阔湖景', 'tags': ['湖景'], 'usable': True},
        {'url': '/static/uploads/1/camp/b.jpg', 'source': 'gallery',
         'caption': '木构营位', 'tags': ['木构'], 'usable': True},
    ]

    def test_local_guide_detail_keeps_layout_and_refs(self):
        """结构化详情必须保留每段 layout / mediaRefs / templateId（杂志渲染的数据前提）。"""
        out = dai._local_detail(
            base={'name': '流萤花谷', 'address': '四川成都', 'hardSpecs': {'可住人数': '4 位'}},
            source_text='湖畔营地，退改规则：提前三天可取消。',
            media=self.MEDIA, template_id='guide')
        self.assertEqual(out['templateId'], 'guide')
        self.assertEqual(len(out['sections']), 7)
        self.assertEqual([s['layout'] for s in out['sections']],
                         ['full', 'text', 'full', 'grid', 'grid', 'split', 'text'])
        for s in out['sections']:
            self.assertIn('layout', s)
            self.assertIn('mediaRefs', s)
            for ref in s['mediaRefs']:
                self.assertIsInstance(ref, int)
                self.assertLess(ref, len(self.MEDIA))
        # 须知段纯文字，不带图
        self.assertEqual(out['sections'][-1]['mediaRefs'], [])

    def test_location_section_uses_address_not_rules(self):
        """位置与交通段用真实地址，不能落回规则兜底文案。"""
        out = dai._local_detail(
            base={'name': '营地', 'address': '成都兴隆湖畔', 'hardSpecs': {}},
            source_text='提前三天可取消。', media=self.MEDIA, template_id='guide')
        body = out['sections'][1]['body']
        self.assertIn('成都兴隆湖畔', body)
        self.assertNotIn('下单后锁定库存', body)

    def test_structured_vs_manual_shape_contract(self):
        """C 端结构化判定依据：templateId 或 ≥2 段且含非 text 布局。
        手动富文本只有 1 个 text 段、无 templateId —— 判定应为 False。"""
        structured = {'templateId': 'guide', 'sections': [
            {'layout': 'full', 'mediaRefs': [0]},
            {'layout': 'text', 'mediaRefs': []}]}
        manual = {'sections': [{'layout': 'text', 'mediaRefs': []}]}

        def is_structured(ai):
            secs = ai.get('sections') or []
            return bool(len(secs) >= 2 and
                        (ai.get('templateId') or any(s.get('layout') != 'text' for s in secs)))

        self.assertTrue(is_structured(structured))
        self.assertFalse(is_structured(manual))

    def test_generate_guide_mock_keeps_structure(self):
        async def run():
            return await dai.generate_camp_detail(
                club_id=1, target_kind='profile',
                base={'name': '流萤花谷', 'address': '成都', 'hardSpecs': {}},
                source_text='湖畔营地，有皮划艇。', media_paths=[],
                media=self.MEDIA, template_id='guide')
        out, usage = asyncio.run(run())
        self.assertEqual(out['templateId'], 'guide')
        self.assertEqual(len(out['sections']), 7)
        self.assertEqual(out['sections'][0]['layout'], 'full')
        self.assertEqual(out['sections'][-1]['headline'], '到店须知')
        self.assertIsNotNone(usage)


if __name__ == '__main__':
    unittest.main(verbosity=2)
