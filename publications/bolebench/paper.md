# Do LLMs Have Research Taste? An Analysis Using BoLeBench

Minglai Yang, Rethvick Sriram Yugendra Babu, Haris Riaz, Kelvin Luu, Renxiong Wang, Kejian Shi, Corey Hu, Razvan-Gabriel Dumitru, Sunjie Hou, Jingxuan Fan, Utkarsh Tyagi, Reza Sanayei, Mian Zhang, Tong Zhao, Daniel Yue Zhang, and Ying Liu.

Preprint submitted December 21, 2026. [arXiv:2612.35887v1](https://arxiv.org/abs/2612.35887v1) · [Full text](https://arxiv.org/html/2612.35887v1) · [PDF](https://arxiv.org/pdf/2612.35887v1) · [DOI 10.48550/arXiv.2612.35887](https://doi.org/10.48550/arXiv.2612.35887)

Project page: [ymingl.com/bolebench](https://ymingl.com/bolebench/) · Data and judge predictions: [github.com/yminglai/bolebench](https://github.com/yminglai/bolebench)

## How does BoLeBench measure an LLM’s research taste?

BoLeBench (BóLèBench, also written BoleBench) tests how well a large language model can choose which machine learning experiment to run. A judge reads two descriptions of attempts at the same task, starting from a shared baseline with matched compute budgets. It predicts which scored higher while the outcomes are hidden. Scores from the actual runs supply the answer key. On AI4AI, the benchmark also tests whether a judge can reject an attempt that falls below baseline, weigh a risky change against a safer one, interpret early experimental evidence, or recognize when a bolder approach will lose. [Section 3, benchmark design](https://arxiv.org/html/2612.35887v1#S3)

## What evidence supports the pairwise scores?

The benchmark contains 4,059 blinded pairs across AI4AI (1,842), arXiv tasks (1,897), RSI-Exam (221), and paper ablations (99). Description length strongly predicts winners in the ablation set, so the authors report their main result on the 3,960 pairs from agent attempts. The highest observed pairwise accuracy was 70.3% for claude-fable-5-1, compared with 66.4% for a nine-judge majority and 50% for random choice. Statistical tests could not distinguish adjacent ranks on the 16-judge leaderboard. [Section 4.1, corpus comparison](https://arxiv.org/html/2612.35887v1#S4.SS1) · [Appendix I.7, ranking uncertainty](https://arxiv.org/html/2612.35887v1#A9.SS7)

## Does choosing the bolder experiment work?

On 1,127 AI4AI pairs where the attempts differed clearly in boldness, always choosing the bolder one was correct 77.9% of the time. Every judge given the full blinded descriptions scored lower on that comparison. On 333 pairs rated equally bold, the rule could make no choice and the best judge reached 63.5%. The other corpora lack these boldness ratings. [Figure 3, equally bold pairs](https://arxiv.org/html/2612.35887v1#S4.F3) · [Table 12, matched comparisons](https://arxiv.org/html/2612.35887v1#A10.T12)

## Can a model pick the best of ten research attempts?

When shown ten attempts at once, claude-fable-5-1 picked the highest-scoring one with 36.0% task-weighted accuracy, compared with 10% for random choice. The experiment used 603 pools drawn from AI4AI and arXiv tasks. Each attempt had one realized outcome, so the study could not measure how often rerunning it would change the winner. [Appendix C, direct selection](https://arxiv.org/html/2612.35887v1#A3.T5) · [Limitations](https://arxiv.org/html/2612.35887v1#Sx1)

## 中文摘要

伯乐基准（BoLeBench）通过实验方案选择来评估大语言模型的科研品味。模型阅读同一机器学习任务的两种方案，在结果未知时预测哪种方案的实测得分更高。四个语料库共含 4,059 对样本，其中 3,960 对来自智能体执行的实验。在这 3,960 对样本上，单个模型最高准确率为 70.3%。在 AI4AI 中，若两种方案的大胆程度有明显差异，总选更大胆的一项可达到 77.9%。直接从十个方案中选出实测最佳方案时，模型最高命中率为 36.0%，随机选择为 10%。[论文全文](https://arxiv.org/html/2612.35887v1)
